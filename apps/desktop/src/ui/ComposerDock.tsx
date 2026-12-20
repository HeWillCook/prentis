import type { RefObject } from 'react'
import { ArrowUp, FileText, Sparkles, Square } from 'lucide-react'
import { modelNames, type Reference, type TeacherModel } from '../contracts'
import { ModelBadge } from './ModelPicker'

type Props = {
  input: RefObject<HTMLTextAreaElement | null>
  model: TeacherModel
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
  openModel: () => void
  submit: (mode: 'send' | 'start' | 'steer') => void
  stop: () => void
}

export function ComposerDock({
  input,
  model,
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
  openModel,
  submit,
  stop,
}: Props) {
  return (
    <div className="study-compose">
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
          placeholder={
            sending
              ? 'Steer your teacher…'
              : hasNext || hasBoard
                ? 'Ask for formulas, a PDF, a visual, or practice…'
                : library
                  ? 'What would you like to work on?'
                  : 'I’d like to learn…'
          }
          value={draft}
          onChange={(e) => compose(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              e.nativeEvent.keyCode !== 229
            ) {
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
            title="Add or manage course materials"
          >
            <FileText />
            {library
              ? unavailable
                ? rawCount - unavailable + ' of ' + rawCount + ' files available'
                : rawCount + (rawCount === 1 ? ' file' : ' files')
              : 'Add materials'}
            {refs.length ? ' · ' + refs.length + ' excerpts' : ''}
          </button>
          <button
            className="compose-model"
            title={'Teacher · ' + modelNames[model] + ' reasoning'}
            disabled={locked || busy || !!otherTeacher}
            onClick={openModel}
          >
            <ModelBadge model={model} />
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
      {sending && hasCurrentRequest && draft.trim() && (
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
