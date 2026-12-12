import { orderSchema, type TraceEvent } from '../../contracts'

export type WakeupProblem = {
  observer: readonly ('read' | 'register' | 'wait')[]
  buffered: boolean
}
export type Verification = { orderCount: number; missed: TraceEvent[][]; safe: boolean }

export function inspectTrace(events: readonly TraceEvent[], buffered: boolean) {
  let item = false
  let registered = false
  let delivered = false
  let skipped = false
  let waiting = false
  let listeners: boolean | null = null
  for (const event of events) {
    switch (event) {
      case 'set': item = true; break
      case 'read':
        if (item) { skipped = true; registered = false }
        break
      case 'register':
        if (!skipped && buffered && listeners === false) delivered = true
        registered = !skipped && !delivered
        break
      case 'signal':
        listeners = registered
        delivered = registered
        registered = false
        break
      case 'wait': waiting = !skipped; break
    }
  }
  return { item, registered, delivered, skipped, waiting, listeners, blocked: waiting && !delivered }
}

export function verify({ observer, buffered }: WakeupProblem): Verification {
  const producer = ['set', 'signal'] as const
  orderSchema.parse([...producer, ...observer])
  if (typeof buffered !== 'boolean') throw new Error('Specify the delivery rule')
  const missed: TraceEvent[][] = []
  let orderCount = 0
  function merge(order: TraceEvent[], sent: number, seen: number) {
    if (sent === producer.length && seen === observer.length) {
      orderCount++
      if (inspectTrace(order, buffered).blocked) missed.push(order)
      return
    }
    if (sent < producer.length) merge([...order, producer[sent]!], sent + 1, seen)
    if (seen < observer.length) merge([...order, observer[seen]!], sent, seen + 1)
  }
  merge([], 0, 0)
  return { orderCount, missed, safe: !missed.length }
}
