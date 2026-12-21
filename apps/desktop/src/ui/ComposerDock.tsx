import { useId, useMemo, useRef, useState, type RefObject } from 'react'
import { ArrowUp, FileText, Settings2, Sparkles, Square } from 'lucide-react'
import {
  bankEntryDetail,
  bankLookupItems,
  matchCommands,
  outsideSitting,
  parseSlash,
  searchQuick,
  type Command,
  type CommandId,
  type QuickItem,
  type SittingContext,
} from '../app'
import type { BankEntry, Reference } from '../contracts'
import { MathText } from './MathText'
import './composer.css'

type Suggestion = {
  key: string
  command?: Command
  item?: QuickItem
  entry?: BankEntry
  // The last row under /f: opens the Bank module itself, searching, suggestions included.
  search?: { command: Command; query: string }
  disabled?: string
}

type Props = {
  input: RefObject<HTMLTextAreaElement | null>
  modelLabel: string
  showBench: boolean
  hasBoard: boolean
  hasNext: boolean
  library: boolean
  rawCount: number
  unavailable: number
  refs: Reference[]
  draft: string
  compose: (value: string) => void
  locked: boolean
  busy: boolean
  sending: boolean
  hasCurrentRequest: boolean
  full: boolean
  canStart: boolean
  otherTeacher?: string
  hasAnswer: boolean
  included: boolean
  entryInput: string
  includeWork: (text: string) => void
  openMaterials: () => void
  folderWarning?: string
  openModel: () => void
  submit: (mode: 'send' | 'start' | 'steer') => void
  stop: () => void
  // Slash commands, bank matches and @mentions. All are optional so other hosts of the dock keep working.
  items?: QuickItem[]
  // The commands this subject can see, so a pack that is off is never suggested. Absent
  // keeps the whole list, which is what a host outside a subject wants.
  commands?: readonly Command[]
  runCommand?: (command: Command, arg: string) => void
  unavailableCommand?: (id: CommandId) => string | undefined
  // The kept bank entries `/f <query>` searches, and the path that opens the chosen one.
  bank?: readonly BankEntry[]
  openBankEntry?: (entry: BankEntry, query: string) => void
  // Why a `/f` match cannot be opened right now, shown on each row like an unavailable command.
  bankUnavailable?: string
  // What the last local command did. Shown under the box, where it stays visible during a reply.
  notice?: string
  // A persistent room notice that stays visible even while the learner has a draft.
  deskNotice?: string
  /** The subject's sitting context gates bank lookups, including the empty /f list. */
  subject?: SittingContext
}

// Names for an @mention. Every typed word must appear in the name, and once the text after @
// starts with a complete name and a space, the mention is done and Enter sends again.
function mentionMatches(items: QuickItem[], query: string) {
  const q = query.toLowerCase()
  if (items.some((i) => q.startsWith(i.label.toLowerCase() + ' '))) return []
  const words = q.trim().split(/\s+/).filter(Boolean)
  return searchQuick(items, query)
    .filter((i) => words.every((w) => i.label.toLowerCase().includes(w)))
    .slice(0, 6)
}

// What a message that starts with / will do, said before Enter is pressed.
function commandNote(draft: string, unavailable?: (id: CommandId) => string | undefined) {
  const slash = parseSlash(draft)
  if (slash.kind === 'escaped') return 'Sends a message that starts with “/”.'
  if (slash.kind === 'unknown') return 'No command “/' + slash.name + '”. Start with // to send a slash.'
  if (slash.kind !== 'command') return undefined
  const blocked = unavailable?.(slash.command.id)
  if (blocked) return blocked
  if (slash.command.uses === 'teacher') return 'Enter asks your teacher: ' + slash.command.title + '.'
  if (slash.command.uses === 'compose') return 'Enter starts a message: ' + slash.command.title + '.'
  return 'Enter runs ' + slash.command.title.toLowerCase() + ' · nothing is sent to your teacher.'
}

export function ComposerDock({
  input,
  modelLabel,
  showBench,
  hasBoard,
  hasNext,
  library,
  rawCount,
  unavailable,
  refs,
  draft,
  compose,
  locked,
  busy,
  sending,
  hasCurrentRequest,
  full,
  canStart,
  otherTeacher,
  hasAnswer,
  included,
  entryInput,
  includeWork,
  openMaterials,
  folderWarning,
  openModel,
  submit,
  stop,
  items,
  commands,
  runCommand,
  unavailableCommand,
  bank,
  openBankEntry,
  bankUnavailable,
  notice,
  deskNotice,
  subject,
}: Props) {
  const list = useId()
  const [caret, setCaret] = useState(0)
  const [active, setActive] = useState(0)
  const [dismissed, dismiss] = useState('')
  const [focused, setFocused] = useState(false)
  const composing = useRef(false)
  const before = draft.slice(0, caret)
  const mention = items && /(?:^|\s)@([^@\n]{0,40})$/.exec(before)
  const slash = runCommand ? parseSlash(draft) : undefined
  const slashName = runCommand && /^\/([a-zA-Z-]*)$/.exec(draft)?.[1]?.toLowerCase()
  // Once "/f " is typed the bar shows what is in the bank, before a single letter of the query:
  // the newest kept entries, then matches as the query grows, and always a way into the
  // whole Bank, so nobody has to remember what they saved.
  const findCommand =
    slash?.kind === 'command' && slash.command.id === 'find' && /^\/[a-zA-Z-]+\s/.test(draft)
      ? slash.command
      : undefined
  const findQuery = findCommand && slash?.kind === 'command' ? slash.arg : undefined
  const bankLookup = useMemo(() => {
    if (findQuery === undefined || !bank) return { entries: [] as BankEntry[] }
    const found = bankLookupItems(bank, findQuery, subject ?? outsideSitting)
    if (found.reason) return found
    const order = new Map(bank.map((entry, index) => [entry.id, index]))
    if (findQuery) {
      // Working-set entries come first, keeping the bank's relevance order inside each.
      return { entries: [...found.entries].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)) }
    }
    return {
      entries: [...found.entries]
        .filter((entry) => entry.status === 'confirmed')
        .sort(
          (a, b) =>
            Number(!!b.pinned) - Number(!!a.pinned) ||
            b.updatedAt - a.updatedAt ||
            b.createdAt - a.createdAt ||
            (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
        ),
    }
  }, [bank, findQuery, subject])
  const bankMatches = bankLookup.entries.slice(0, 5)
  const bankReason = findQuery !== undefined ? bankLookup.reason : undefined
  const context =
    findQuery !== undefined
      ? 'find:' + draft
      : slashName !== undefined
        ? 'slash:' + draft
        : mention
          ? 'at:' + (caret - mention[1]!.length)
          : ''
  const suggestions: Suggestion[] =
    !focused || !context || context === dismissed || locked || /[\r\n]/.test(draft)
      ? []
      : findQuery !== undefined
        ? bankReason
          ? []
          : [
              ...bankMatches.map((entry) => ({ key: 'b:' + entry.id, entry, disabled: bankUnavailable })),
              { key: 'bank-search', search: { command: findCommand!, query: findQuery } },
            ]
        : slashName !== undefined
          ? matchCommands(slashName, commands).map((c) => ({
              key: c.id,
              command: c,
              disabled: unavailableCommand?.(c.id),
            }))
          : mentionMatches(items!, mention![1]!).map((i) => ({ key: i.key, item: i }))
  const current = Math.min(active, Math.max(0, suggestions.length - 1))
  const bankList = findQuery !== undefined
  const listLabel = bankList ? 'Bank matches' : slashName !== undefined ? 'Commands' : 'Mention a file or saved item'
  const announcement = suggestions.length
    ? bankList
      ? `${bankMatches.length} bank ${bankMatches.length === 1 ? 'match' : 'matches'} shown.`
      : slashName !== undefined
        ? `${suggestions.length} ${suggestions.length === 1 ? 'command' : 'commands'} shown.`
        : `${suggestions.length} ${suggestions.length === 1 ? 'suggestion' : 'suggestions'} shown.`
    : ''
  // A local command's result stays until the learner starts typing again.
  const note = bankReason || commandNote(draft, unavailableCommand) || (draft.trim() ? undefined : notice || undefined)
  const placeholder =
    (sending
      ? 'Steer your teacher…'
      : hasNext || hasBoard
        ? 'Ask for formulas, a PDF, a visual, or practice…'
        : library
          ? 'What would you like to work on?'
          : 'I’d like to learn…') + ' · / for commands'
  function place(value: string, at: number) {
    compose(value)
    requestAnimationFrame(() => {
      input.current?.setSelectionRange(at, at)
      setCaret(at)
    })
  }
  function choose(s: Suggestion | undefined, key: 'enter' | 'tab' = 'enter') {
    if (!s || s.disabled) return
    setActive(0)
    if (s.command) {
      if (s.command.arg) place('/' + s.command.slash + ' ', s.command.slash.length + 2)
      else if (key === 'tab') place('/' + s.command.slash, s.command.slash.length + 1)
      else {
        compose('')
        runCommand?.(s.command, '')
      }
      return
    }
    if (s.entry) {
      // Tab only moves through the bar; opening a bank entry is Enter or click.
      if (key === 'tab') return
      openBankEntry?.(s.entry, findQuery ?? '')
      return
    }
    if (s.search) {
      if (key === 'tab') return
      compose('')
      runCommand?.(s.search.command, s.search.query)
      return
    }
    const start = caret - mention![1]!.length - 1
    const text = '@' + s.item!.label + ' '
    place(draft.slice(0, start) + text + draft.slice(caret), start + text.length)
  }
  return (
    <div className="study-compose">
      <span className="composer-suggest-count" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
      {suggestions.length > 0 && (
        <ul className="composer-suggest" role="listbox" id={list} aria-label={listLabel}>
          {suggestions.map((s, index) => (
            <li
              key={s.key}
              id={list + '-' + index}
              role="option"
              aria-selected={index === current}
              aria-disabled={s.disabled ? true : undefined}
              className={index === current ? 'active' : undefined}
              onMouseMove={() => setActive(index)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(s)}
            >
              {s.command ? (
                <>
                  <span className="slash">
                    /{s.command.slash}
                    {s.command.arg ? ' ‹' + s.command.arg + '›' : ''}
                  </span>
                  <span className="suggest-title">{s.command.title}</span>
                  {s.disabled ? (
                    <small>{s.disabled}</small>
                  ) : s.command.keys ? (
                    <kbd>{s.command.keys}</kbd>
                  ) : (
                    <small>{s.command.uses === 'teacher' ? 'asks your teacher' : 'local'}</small>
                  )}
                </>
              ) : s.search ? (
                <>
                  <span className="suggest-title">
                    {s.search.query ? `Search the Bank for “${s.search.query}”` : 'Open the Bank'}
                  </span>
                  <small>{bankMatches.length ? 'everything, including suggestions' : bank?.length ? 'no kept match · see everything' : 'your bank is empty'}</small>
                </>
              ) : s.entry ? (
                <>
                  <span className="suggest-title">
                    <MathText>{s.entry.title}</MathText>
                  </span>
                  <small>{s.disabled ?? bankEntryDetail(s.entry)}</small>
                </>
              ) : (
                <>
                  <span className="suggest-title">
                    <MathText>{s.item!.label}</MathText>
                  </span>
                  <small>{s.item!.detail}</small>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="question-form">
        {showBench && <Sparkles className="ask-star" aria-hidden="true" />}
        <textarea
          aria-label="Ask the teacher"
          ref={input}
          rows={showBench ? 1 : 2}
          readOnly={locked}
          aria-keyshortcuts="Enter Shift+Enter"
          title={
            sending
              ? 'Enter to interrupt and resend with your direction · Shift+Enter for a new line'
              : 'Enter to send · Shift+Enter for a new line'
          }
          maxLength={4000}
          placeholder={placeholder}
          value={draft}
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-expanded={suggestions.length > 0}
          aria-controls={suggestions.length ? list : undefined}
          aria-activedescendant={suggestions.length ? list + '-' + current : undefined}
          onChange={(e) => {
            setCaret(e.target.selectionStart ?? e.target.value.length)
            setActive(0)
            compose(e.target.value)
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
          onCompositionStart={() => {
            composing.current = true
          }}
          onCompositionEnd={() => {
            composing.current = false
          }}
          onKeyDown={(e) => {
            const inComposition =
              composing.current || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229
            if (suggestions.length && !inComposition) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                setActive((current + (e.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length)
                return
              }
              if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && !e.shiftKey)) {
                e.preventDefault()
                choose(suggestions[current], e.key === 'Tab' ? 'tab' : 'enter')
                return
              }
              if (e.key === 'Escape') {
                // Closing the list never also interrupts a running reply.
                e.preventDefault()
                dismiss(context)
                return
              }
            }
            if (e.key === 'Enter' && !e.shiftKey && !inComposition) {
              e.preventDefault()
              if (!e.repeat && !locked) submit(sending ? 'steer' : 'send')
            }
          }}
        />
        <div className="study-line">
          {hasAnswer && !included && (
            <button
              className="suggestion"
              disabled={locked}
              onClick={() => includeWork('My work: ' + entryInput)}
            >
              Include my work
            </button>
          )}
          <button
            className="study-files"
            disabled={locked}
            onClick={openMaterials}
            title={folderWarning ? 'Check sync: ' + folderWarning : 'Add or manage course materials'}
          >
            <FileText />
            {library
              ? unavailable
                ? rawCount - unavailable + ' of ' + rawCount + ' files available'
                : rawCount + (rawCount === 1 ? ' file' : ' files')
              : 'Add materials'}
            {refs.length ? ' · ' + refs.length + ' excerpts' : ''}
            {folderWarning ? ' · Check sync' : ''}
          </button>
          <button
            className="compose-model"
            title={'Model · ' + modelLabel}
            disabled={locked || busy || !!otherTeacher}
            onClick={openModel}
          >
            <Settings2 /> <span>{modelLabel}</span>
          </button>
          {busy && !hasCurrentRequest ? null : busy ? (
            <button
              className="stop-pill"
              aria-label="Stop"
              title="Stop reply"
              onClick={stop}
            >
              <Square />
            </button>
          ) : (
            <button
              className={'primary' + (canStart ? '' : ' send-pill')}
              aria-label={canStart ? undefined : 'Send'}
              disabled={!!otherTeacher || (!canStart && !draft.trim()) || full}
              onClick={() => submit(canStart ? 'start' : 'send')}
            >
              {canStart ? 'Plan my first lesson' : showBench ? null : 'Send'} <ArrowUp />
            </button>
          )}
          {sending && hasCurrentRequest && draft.trim() && (
            <button
              className="primary"
              title="Interrupt and resend with this direction"
              onClick={() => submit('steer')}
            >
              Steer <ArrowUp />
            </button>
          )}
        </div>
      </div>
      {note && !suggestions.length && (
        <small className="composer-command-note" role="status">
          {note}
        </small>
      )}
      {deskNotice && (
        <small className="composer-command-note" role="status">
          {deskNotice}
        </small>
      )}
      {sending && hasCurrentRequest && draft.trim() && !note && (
        <small className="chat-scope">
          Steer stops this reply and adds your direction to the question.
        </small>
      )}
      {otherTeacher && (
        <small role="status">Teacher working in {otherTeacher}. You can send when it finishes.</small>
      )}
    </div>
  )
}
