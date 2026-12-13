import { ArrowDown, ArrowUp } from 'lucide-react'
import type { TraceEvent } from '../contracts'
import { actor, eventLabels } from '../teaching-tools'

const exportNames = { read: 'Check flag', register: 'Subscribe', wait: 'Wait for event', set: 'Finish export', signal: 'Publish event' }

type Props = {
  order: TraceEvent[]
  editing: boolean
  worker?: boolean
  cursor?: number
  move(index: number, direction: 1 | -1): void
}

export function EventOrder({ order, editing, worker, cursor, move }: Props) {
  const reads = order.flatMap((event, index) => (event === 'read' ? [index] : []))
  const number = (event: TraceEvent, index: number) => (order.filter(e => e === event).length > 1 ? ' ' + (order.slice(0, index + 1).filter(e => e === event).length) : '')
  return <ol className="export-order">
    {order.map((event, index) => {
      const sender = actor(event) === 'Notifier'
      const name = worker ? eventLabels[event] + number(event, index) : exportNames[event] + (event === 'read' ? ' ' + (reads.indexOf(index) + 1) : '')
      return <li key={index + ':' + event} data-done={cursor !== undefined && cursor > index}>
        <span className={'key mini ' + (cursor === index ? 'hot' : cursor !== undefined && cursor > index ? 'past' : '')}>{index + 1}</span>
        <strong className={sender ? 'editor' : 'panel'}>{worker ? actor(event) : sender ? 'Editor' : 'Panel'}</strong>
        <span>{name}</span>
        {([-1, 1] as const).map(direction => {
          const adjacent = order[index + direction]
          return <button key={direction} className="icon" aria-label={'Move ' + name + (direction < 0 ? ' earlier' : ' later')}
            disabled={!editing || !adjacent || actor(adjacent) === actor(event)}
            onClick={() => move(index, direction)}>
            {direction < 0 ? <ArrowUp /> : <ArrowDown />}
          </button>
        })}
      </li>
    })}
  </ol>
}
