import { useRef, useState } from 'react'
import { lookupCountsAsHelp, newSubject, saveSheet } from '../app'
import type { Subject } from '../contracts'
import { BankModule } from './BankModule'
import { BankSuggestionOffer } from './BankSuggestionOffer'
import { SheetPanel } from './SheetPanel'
import { localClock } from './clock'
import { useBankState } from './useBankState'
import { exampleBank } from './exampleBank'
import type { ExampleLab as VisualCheckLab } from './exampleLab'

const noop = () => {}
export function VisualBankLab({ lab }: {lab: VisualCheckLab}) {
  const [data, setData] = useState<Subject>(() => ({
    ...newSubject('sample', 'Statistics'),
    // Mark the whole fraction here. The adjacent symbol check targets s and the radical separately.
    bank: exampleBank.map(entry =>
      lab.mode === 'formula' && entry.id === 'vc-working-ci' ? {
        ...entry, symbols: [
          ...(entry.symbols ?? []).slice(0, 2),
          {symbol: '\\frac{s}{\\sqrt{n}}', meaning:'Standard error', color:'violet'},
        ],
      } : entry),
  }))
  const live = useRef(data)
  const edit = (next: Subject) => { live.current = next; setData(next) }
  const [message, say] = useState('')
  const [open, setOpen] = useState(true)
  const [rows] = useState(() => (data.bank ?? []).filter(e => e.status === 'unverified'))
  const [history, log] = useState<{label: string; run: () => string | undefined}[]>([])
  const [historyOpen, setHistoryOpen] = useState(lab.mode === 'stale')
  const bank = useBankState({
    data, live: () => live.current, edit, say, go: noop, showTiles: noop, showHistory: noop,
    setTileArrivals: noop, pushChip: noop, noteOrigin: noop, reveal: noop,
    record(next, change) {
      edit(next)
      const run = () => {
        const refusal = change.refusal?.(live.current)
        if (refusal) return refusal
        edit(change.undo(live.current))
        log(items => items.filter(item => item.run !== run))
      }
      log(items => [...items, {label: change.historyLabel ?? change.label, run}])
      return run
    },
  })
  if (!open) return <button onClick={() => setOpen(true)}>Reopen {lab.kind === 'sheet' ? 'sheet' : 'Bank'}</button>
  if (lab.kind === 'sheet') return <SheetPanel inline data={data} close={() => setOpen(false)}
    save={ids => {
      const result = saveSheet(data, ids, localClock())
      edit(result.data)
      return result.reason
    }} />
  const reveal = ['formula','symbols','legend','math','focus'].includes(lab.mode)
  return <>
    {lab.mode === 'help' && <label>Sample answer <input placeholder="Enter a value" /></label>}
    {message && <p role="status">{message}</p>}
    {lab.mode === 'offer' ?
      <BankSuggestionOffer rows={rows} bank={bank.entries} dismissed={bank.offerDismissed(rows)}
        keep={bank.confirm} undo={bank.undo} undoInfo={bank.info} dismiss={id => bank.dismissOffer(rows, id)}
        say={say} reveal={id => say(bank.entries.find(e => e.id === id)?.body ?? '')}
        revealMore={() => say('Two sample suggestions')} /> :
      <BankModule entries={bank.entries} subject={data} onClose={() => setOpen(false)}
        onEntryRead={entry => { if (lab.mode === 'help' && lookupCountsAsHelp(entry)) say('With reference') }}
        onRemove={bank.remove} onConfirm={bank.confirm} onPin={bank.pin}
        onUndo={bank.undo} tokenFor={bank.undoToken} undone={bank.undone}
        onHistory={() => setHistoryOpen(true)}
        drill={lab.mode === 'recall' ? {record: bank.drill, finish: bank.finishDrill} : undefined}
        highlight={reveal ? {entryId: lab.mode === 'math' ? 'vc-table-z' : 'vc-working-ci', nonce: 1} : undefined} />}
    {historyOpen && <section className="bank-lab-history" aria-label="History">
      <h2>History</h2>
      <p>Everything you closed, removed or changed. Undo works until you close this subject.</p>
      {history.length ? history.map(({label, run}, i) =>
        <p key={i}>{label} <button onClick={() => say(run() ?? 'Restored')}>Undo change</button></p>)
        : <p>No changes yet.</p>}
    </section>}
  </>
}
