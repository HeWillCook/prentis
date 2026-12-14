import type { BankEntry, Subject, WorkspaceModule } from '../contracts'
import { bankBodyKey } from './bank'
import { BANK_MODULE_ID, BANK_MODULE_TITLE, ensureBankModule, isBankModule, withWorkspace } from './workspace'

// Earlier Add to bank actions created one local reference module per block with id pin-<time>.
// Only modules that match that exact shape AND whose every section maps to a bank entry are
// positively identified as bank-created; teacher sheets and saved copies look different and
// are never folded. Any module carrying learner notes, chat or an intro is left untouched so
// nothing the learner wrote can be lost.
function sectionMatchesEntry(sectionBody: string, entry: BankEntry): boolean {
  const content = sectionBody.trim()
  const body = entry.body.trim()
  if (!content || !body) return false
  if (content === body || content.startsWith(body)) return true
  const contentKey = bankBodyKey(content)
  const bodyKey = bankBodyKey(body)
  if (!contentKey || !bodyKey) return false
  return (
    contentKey === bodyKey ||
    contentKey.startsWith(bodyKey + ' ') ||
    contentKey.includes(' ' + bodyKey + ' ')
  )
}

function legacyBankMatches(
  mod: WorkspaceModule,
  bank: BankEntry[],
): { entryIds: string[]; foldable: boolean } | undefined {
  if (mod.kind !== 'reference' || mod.bankModule) return undefined
  if (mod.savedId || mod.role || mod.origin !== 'local' || !mod.id.startsWith('pin-')) return undefined
  const ids: string[] = []
  for (const section of mod.sections) {
    const match = bank.find((entry) => sectionMatchesEntry(section.body, entry))
    if (!match) return undefined
    ids.push(match.id)
  }
  if (!ids.length) return undefined
  const foldable = !mod.notes.length && !mod.chat?.length && !mod.intro
  return { entryIds: [...new Set(ids)], foldable }
}

function unusedBankId(modules: WorkspaceModule[]): string {
  const used = new Set(modules.map((m) => m.id))
  if (!used.has(BANK_MODULE_ID)) return BANK_MODULE_ID
  let n = 1
  while (used.has(`${BANK_MODULE_ID}-${n}`)) n++
  return `${BANK_MODULE_ID}-${n}`
}

// Pure and idempotent. Folds old Add to bank reference modules into the subject's one Bank
// module, marks their entries pinned, and leaves every other module and all bank data alone.
export function migrateBankModules(data: Subject): Subject {
  const bank = data.bank ?? []
  if (!data.workspace || !bank.length) return data

  const pinnedIds = new Set<string>()
  const foldable: WorkspaceModule[] = []
  for (const mod of data.workspace.modules) {
    const found = legacyBankMatches(mod, bank)
    if (!found) continue
    for (const id of found.entryIds) pinnedIds.add(id)
    if (found.foldable) foldable.push(mod)
  }

  let bankChanged = false
  const nextBank = bank.map((entry) => {
    if (!pinnedIds.has(entry.id) || entry.pinned === true) return entry
    bankChanged = true
    return { ...entry, pinned: true }
  })

  if (!foldable.length) {
    return bankChanged ? { ...data, bank: nextBank } : data
  }

  const foldedIds = new Set(foldable.map((m) => m.id))
  const foldedOpen = foldable.some((m) => m.open && !m.minimized)
  const foldedFocused = foldable.some((m) => m.id === data.workspace!.focused)
  let remaining = data.workspace.modules.filter((m) => !foldedIds.has(m.id))
  const existing = remaining.find(isBankModule)
  const mergedRefs = [...foldable.flatMap((m) => (m.kind === 'reference' ? m.refs : []))]
  const mergedSourceIds = [
    ...new Set(foldable.flatMap((m) => (m.kind === 'reference' ? m.sourceIds ?? [] : []))),
  ].slice(0, 2000)
  const mergedLibrary = foldable.some((m) => m.kind === 'reference' && m.library)
  const mergedTopic = foldable.find((m) => m.topicId)?.topicId

  let bankId: string
  if (existing) {
    bankId = existing.id
    remaining = remaining.map((m) => {
      if (m.id !== existing.id || m.kind !== 'reference') return m
      const uniqueRefs = [...new Map([...m.refs, ...mergedRefs].map((r) => [JSON.stringify(r), r])).values()].slice(0, 8)
      const next: WorkspaceModule = {
        ...m,
        ...(foldedOpen ? { open: true } : {}),
        ...(mergedLibrary ? { library: true } : {}),
        ...(mergedSourceIds.length ? { sourceIds: [...new Set([...(m.sourceIds ?? []), ...mergedSourceIds])].slice(0, 2000) } : {}),
        ...(uniqueRefs.length ? { refs: uniqueRefs } : {}),
        ...(!m.topicId && mergedTopic ? { topicId: mergedTopic } : {}),
      }
      if (foldedOpen && m.minimized) delete next.minimized
      return next
    })
  } else {
    bankId = unusedBankId(remaining)
    const createdAt = Math.min(...foldable.map((m) => m.createdAt))
    const created: WorkspaceModule = {
      id: bankId,
      kind: 'reference',
      open: foldedOpen,
      title: BANK_MODULE_TITLE,
      ...(mergedTopic ? { topicId: mergedTopic } : {}),
      createdAt: Number.isFinite(createdAt) ? createdAt : 0,
      origin: 'local',
      refs: [...new Map(mergedRefs.map((r) => [JSON.stringify(r), r])).values()].slice(0, 8),
      sections: [{ id: 's1', body: 'Formulas, tables, definitions and rules you keep with Add to bank.' }],
      notes: [],
      bankModule: true,
      ...(mergedLibrary ? { library: true } : {}),
      ...(mergedSourceIds.length ? { sourceIds: mergedSourceIds } : {}),
    }
    remaining = [...remaining, created]
  }

  const focused = foldedFocused || foldedOpen ? bankId : data.workspace.focused
  const next: Subject = {
    ...data,
    ...(bankChanged ? { bank: nextBank } : {}),
  }
  return withWorkspace(next, (ws) => ({
    ...ws,
    modules: remaining,
    ...(focused ? { focused } : {}),
  }))
}

// Open the one Bank module at a search, or at a newly added entry.
export function openBankModule(
  data: Subject,
  now: number,
  open = true,
): { data: Subject; moduleId: string } {
  return ensureBankModule(data, now, undefined, open)
}
