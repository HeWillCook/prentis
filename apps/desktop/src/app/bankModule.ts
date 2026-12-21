import type { BankEntry, Subject, WorkspaceModule } from '../contracts'
import { sittingAllows } from '../learning'
import { bankBodyKey, normalize } from './bank'
import { BANK_MODULE_ID, BANK_MODULE_TITLE, ensureBankModule, isBankModule } from './workspace'

// Earlier Add to bank actions created one local reference module per block with id pin-<time>.
// Only modules that match that exact shape AND whose every section is exactly a bank entry's
// body (after the bank's body normalization) are positively identified as bank-created.
// Nothing is ever deleted: overlapping cards are tucked away (minimized and closed) with
// their sections, notes and chat intact, and can still be reopened from History.

const SHORT_BODY = 12

function sectionMatchesEntry(section: { heading?: string; body: string }, entry: BankEntry): boolean {
  const contentKey = bankBodyKey(section.body)
  const bodyKey = bankBodyKey(entry.body)
  if (!contentKey || !bodyKey || contentKey !== bodyKey) return false
  // A very short body such as "$n$" is ambiguous on its own, so it also has to carry the
  // entry's title. Normalization makes "M S E" and "MSE" the same name.
  if (bodyKey.length < SHORT_BODY) {
    return !!section.heading && normalize(section.heading) === normalize(entry.title)
  }
  return true
}

function isLegacyBankCard(mod: WorkspaceModule): mod is Extract<WorkspaceModule, { kind: 'reference' }> {
  return (
    mod.kind === 'reference' &&
    !mod.bankModule &&
    !mod.savedId &&
    !mod.role &&
    mod.origin === 'local' &&
    mod.id.startsWith('pin-')
  )
}

function legacyBankMatches(
  mod: WorkspaceModule,
  bank: BankEntry[],
): { entryIds: string[]; tuckable: boolean } | undefined {
  if (!isLegacyBankCard(mod)) return undefined
  const ids: string[] = []
  for (const section of mod.sections) {
    const match = bank.find((entry) => sectionMatchesEntry(section, entry))
    if (!match) return undefined
    ids.push(match.id)
  }
  if (!ids.length) return undefined
  // Notes, chat and an intro stay with a module we do not tuck; the card is left as it was.
  const tuckable = !mod.notes.length && !mod.chat?.length && !mod.intro
  return { entryIds: [...new Set(ids)], tuckable }
}

function unusedBankId(modules: WorkspaceModule[]): string {
  const used = new Set(modules.map((m) => m.id))
  if (!used.has(BANK_MODULE_ID)) return BANK_MODULE_ID
  let n = 1
  while (used.has(`${BANK_MODULE_ID}-${n}`)) n++
  return `${BANK_MODULE_ID}-${n}`
}

// Pure and runs at most once per subject. Identifies legacy pin-* cards exactly, tucks the
// clean matches without removing them, marks their confirmed entries pinned, and merges the cards'
// provenance into the subject's one Bank module. Anything unmatched or carrying extra text,
// notes, chat or an intro is left untouched. Returns the same object when nothing changes.
export function migrateBankModules(data: Subject): Subject {
  if (!data.workspace || data.workspace.bankFold === 1) return data
  const bank = data.bank ?? []

  const pinnedIds = new Set<string>()
  const tuckable: WorkspaceModule[] = []
  const tuckedIds = new Set<string>()
  let evaluatedLegacy = false
  for (const mod of data.workspace.modules) {
    if (!isLegacyBankCard(mod)) continue
    evaluatedLegacy = true
    if (!bank.length) continue
    const found = legacyBankMatches(mod, bank)
    if (!found) continue
    for (const id of found.entryIds) pinnedIds.add(id)
    if (!found.tuckable) continue
    tuckable.push(mod)
    tuckedIds.add(mod.id)
  }

  let bankChanged = false
  const nextBank = bank.map((entry) => {
    if (!pinnedIds.has(entry.id) || entry.pinned === true || entry.status !== 'confirmed') return entry
    bankChanged = true
    return { ...entry, pinned: true }
  })

  // A card already tucked and an entry already pinned means there is nothing to fold, but
  // a legacy card that was evaluated still records the one-time marker so a later entry
  // cannot revisit and tuck it.
  const needsTuck = tuckable.some((m) => !m.minimized || m.open)
  if (!needsTuck && !bankChanged) {
    if (!evaluatedLegacy) return data
    return { ...data, workspace: { ...data.workspace, bankFold: 1 as const } }
  }

  const foldedOpen = tuckable.some((m) => m.open && !m.minimized)
  const focusedTucked = !!data.workspace.focused && tuckedIds.has(data.workspace.focused)
  const mergedRefs = [...tuckable.flatMap((m) => (m.kind === 'reference' ? m.refs : []))]
  const mergedSourceIds = [
    ...new Set(tuckable.flatMap((m) => (m.kind === 'reference' ? m.sourceIds ?? [] : []))),
  ].slice(0, 2000)
  const mergedLibrary = tuckable.some((m) => m.kind === 'reference' && m.library)
  const mergedTopic = tuckable.find((m) => m.topicId)?.topicId

  let modules: WorkspaceModule[] = []
  let bankId = ''
  let existingBank: WorkspaceModule | undefined
  if (tuckable.length || needsTuck) {
    existingBank = data.workspace.modules.find(isBankModule)
  }
  if (tuckable.length) {
    if (existingBank) {
      bankId = existingBank.id
      modules = data.workspace.modules.map((m) => {
        if (tuckedIds.has(m.id)) return { ...m, open: false, minimized: true }
        if (m.id !== existingBank!.id || m.kind !== 'reference') return m
        const uniqueRefs = [...new Map([...m.refs, ...mergedRefs].map((r) => [JSON.stringify(r), r])).values()].slice(0, 8)
        const uniqueSources = [...new Set([...(m.sourceIds ?? []), ...mergedSourceIds])].slice(0, 2000)
        const next: WorkspaceModule = {
          ...m,
          ...(foldedOpen || focusedTucked ? { open: true } : {}),
          ...(mergedLibrary ? { library: true } : {}),
          ...(uniqueSources.length ? { sourceIds: uniqueSources } : {}),
          ...(uniqueRefs.length ? { refs: uniqueRefs } : {}),
          ...(!m.topicId && mergedTopic ? { topicId: mergedTopic } : {}),
        }
        if ((foldedOpen || focusedTucked) && m.minimized) delete next.minimized
        return next
      })
    } else {
      bankId = unusedBankId(data.workspace.modules)
      const createdAt = Math.min(...tuckable.map((m) => m.createdAt))
      const created: WorkspaceModule = {
        id: bankId,
        kind: 'reference',
        open: foldedOpen || focusedTucked,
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
      modules = [
        ...data.workspace.modules.map((m) =>
          tuckedIds.has(m.id) ? ({ ...m, open: false, minimized: true } as WorkspaceModule) : m,
        ),
        created,
      ]
    }
  } else {
    modules = data.workspace.modules
  }

  // Only steal focus when the focused card itself was tucked away; then the Bank module takes it.
  const desiredFocus = focusedTucked ? bankId : data.workspace.focused
  // Write the desk directly rather than re-laying it out: modules the migration did not
  // tuck stay byte-for-byte as they were, and the desk lays itself out when next rendered.
  return {
    ...data,
    ...(bankChanged ? { bank: nextBank } : {}),
    workspace: {
      ...data.workspace,
      modules,
      ...(desiredFocus ? { focused: desiredFocus } : {}),
      bankFold: 1 as const,
    },
  }
}

// Open the one Bank module at a search, or at a newly added entry, carrying the source
// module's provenance into it.
export function openBankModule(
  data: Subject,
  now: number,
  open = true,
  source?: WorkspaceModule,
): { data: Subject; moduleId: string; reason?: string } {
  const permission = sittingAllows(data, 'bank-open')
  if (!permission.allowed) return { data, moduleId: '', reason: permission.refusal }
  return ensureBankModule(data, now, source, open)
}
