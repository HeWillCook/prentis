import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { CalendarDays } from 'lucide-react'
import { isCalendarDay } from '../contracts'
import './date-picker.css'

type View = 'day' | 'month' | 'year'
type Day = { y: number; m: number; d: number }

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const WEEKDAYS = [
  ['Su', 'Sunday'],
  ['Mo', 'Monday'],
  ['Tu', 'Tuesday'],
  ['We', 'Wednesday'],
  ['Th', 'Thursday'],
  ['Fr', 'Friday'],
  ['Sa', 'Saturday'],
] as const

const pad = (value: number, size = 2) => String(value).padStart(size, '0')

function parse(value: string): Day | undefined {
  if (!isCalendarDay(value)) return undefined
  const [y, m, d] = value.split('-').map(Number)
  return { y: y!, m: m! - 1, d: d! }
}

function iso({ y, m, d }: Day) {
  return `${pad(y, 4)}-${pad(m + 1)}-${pad(d)}`
}

function today(): Day {
  const now = new Date()
  return { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() }
}

function daysInMonth(y: number, m: number) {
  return new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
}

function shiftDay(date: Day, amount: number): Day {
  const next = new Date(Date.UTC(date.y, date.m, date.d + amount))
  return { y: next.getUTCFullYear(), m: next.getUTCMonth(), d: next.getUTCDate() }
}

function shiftMonth(date: Day, months: number): Day {
  const anchor = new Date(Date.UTC(date.y, date.m + months, 1))
  const y = anchor.getUTCFullYear()
  const m = anchor.getUTCMonth()
  return { y, m, d: Math.min(date.d, daysInMonth(y, m)) }
}

function dayLabel(date: Day) {
  return `${date.d} ${MONTHS[date.m]} ${date.y}`
}

export type ExamDatePickerProps = {
  value: string
  onChange: (value: string) => void
  /** Validation sentence shown under the field, as the other contract fields do. */
  problem?: string
  label?: string
}

/**
 * A YYYY-MM-DD field that still accepts typing plus an accessible calendar.
 * The grid zooms day -> month -> year, jumps by decade, and moves by keyboard.
 */
export function ExamDatePicker({ value, onChange, problem, label = 'Exam date' }: ExamDatePickerProps) {
  const id = useId()
  const errorId = `${id}-error`
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const seed = () => parse(value) ?? today()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>('day')
  const [cursor, setCursor] = useState(() => {
    const start = seed()
    return { y: start.y, m: start.m }
  })
  const [dayFocus, setDayFocus] = useState<Day>(seed)

  const selected = parse(value)
  const selectedISO = selected ? iso(selected) : ''
  const todayISO = iso(today())
  const focusISO = iso(dayFocus)

  function close(refocus: boolean) {
    setOpen(false)
    if (refocus) trigger.current?.focus()
  }

  function expand() {
    if (open) {
      setOpen(false)
      return
    }
    const start = seed()
    setCursor({ y: start.y, m: start.m })
    setDayFocus(start)
    setView('day')
    setOpen(true)
  }

  function choose(date: Day) {
    onChange(iso(date))
    close(true)
  }

  useEffect(() => {
    if (!open) return
    function away(event: PointerEvent) {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  // When a view opens or a keyboard move crosses a boundary, put focus on the active cell.
  useEffect(() => {
    if (!open) return
    const host = pop.current
    if (!host) return
    let target: HTMLButtonElement | null = null
    if (view === 'day') target = host.querySelector<HTMLButtonElement>(`[data-date="${focusISO}"]`)
    else if (view === 'month') target = host.querySelector<HTMLButtonElement>(`[data-month="${cursor.m}"]`)
    else target = host.querySelector<HTMLButtonElement>(`[data-year="${cursor.y}"]`)
    target?.focus()
  }, [open, view, focusISO, cursor.m, cursor.y])

  function step(direction: -1 | 1) {
    if (view === 'day') {
      const next = shiftMonth(dayFocus, direction)
      setDayFocus(next)
      setCursor({ y: next.y, m: next.m })
      return
    }
    if (view === 'month') {
      const y = cursor.y + direction
      const m = cursor.m
      setCursor({ y, m })
      setDayFocus((current) => ({ y, m, d: Math.min(current.d, daysInMonth(y, m)) }))
      return
    }
    const decade = Math.floor(cursor.y / 10) * 10 + direction * 10
    const m = cursor.m
    setCursor({ y: decade, m })
    setDayFocus((current) => ({ y: decade, m, d: Math.min(current.d, daysInMonth(decade, m)) }))
  }

  function stepLabel(direction: -1 | 1) {
    if (view === 'day') return direction < 0 ? 'Previous month' : 'Next month'
    if (view === 'month') return direction < 0 ? 'Previous year' : 'Next year'
    return direction < 0 ? 'Previous decade' : 'Next decade'
  }

  function dayKeys(event: KeyboardEvent) {
    let next: Day | undefined
    const weekday = new Date(Date.UTC(dayFocus.y, dayFocus.m, dayFocus.d)).getUTCDay()
    switch (event.key) {
      case 'ArrowLeft':
        next = shiftDay(dayFocus, -1)
        break
      case 'ArrowRight':
        next = shiftDay(dayFocus, 1)
        break
      case 'ArrowUp':
        next = shiftDay(dayFocus, -7)
        break
      case 'ArrowDown':
        next = shiftDay(dayFocus, 7)
        break
      case 'Home':
        next = shiftDay(dayFocus, -weekday)
        break
      case 'End':
        next = shiftDay(dayFocus, 6 - weekday)
        break
      case 'PageUp':
        next = shiftMonth(dayFocus, event.shiftKey ? -12 : -1)
        break
      case 'PageDown':
        next = shiftMonth(dayFocus, event.shiftKey ? 12 : 1)
        break
      default:
        return
    }
    event.preventDefault()
    setDayFocus(next)
    setCursor((current) =>
      next!.y === current.y && next!.m === current.m ? current : { y: next!.y, m: next!.m },
    )
  }

  function monthKeys(event: KeyboardEvent) {
    let next: number | undefined
    switch (event.key) {
      case 'ArrowLeft':
        next = cursor.m - 1
        break
      case 'ArrowRight':
        next = cursor.m + 1
        break
      case 'ArrowUp':
        next = cursor.m - 3
        break
      case 'ArrowDown':
        next = cursor.m + 3
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = 11
        break
      default:
        return
    }
    event.preventDefault()
    setCursor((current) => ({ ...current, m: Math.max(0, Math.min(11, next!)) }))
  }

  function yearKeys(event: KeyboardEvent) {
    const decade = Math.floor(cursor.y / 10) * 10
    let next: number | undefined
    switch (event.key) {
      case 'ArrowLeft':
        next = cursor.y - 1
        break
      case 'ArrowRight':
        next = cursor.y + 1
        break
      case 'ArrowUp':
        next = cursor.y - 2
        break
      case 'ArrowDown':
        next = cursor.y + 2
        break
      case 'Home':
        next = decade
        break
      case 'End':
        next = decade + 9
        break
      case 'PageUp':
        next = cursor.y - 10
        break
      case 'PageDown':
        next = cursor.y + 10
        break
      default:
        return
    }
    event.preventDefault()
    setCursor((current) => ({ ...current, y: Math.max(1, next!) }))
  }

  function chooseMonth(month: number) {
    const y = cursor.y
    setCursor({ y, m: month })
    setDayFocus((current) => ({ y, m: month, d: Math.min(current.d, daysInMonth(y, month)) }))
    setView('day')
  }

  function chooseYear(year: number) {
    const m = cursor.m
    setCursor({ y: year, m })
    setDayFocus((current) => ({ y: year, m, d: Math.min(current.d, daysInMonth(year, m)) }))
    setView('month')
  }

  const first = new Date(Date.UTC(cursor.y, cursor.m, 1))
  const startDay = first.getUTCDay()
  const gridCount = Math.ceil((startDay + daysInMonth(cursor.y, cursor.m)) / 7) * 7
  const cells = Array.from({ length: gridCount }, (_, index) =>
    shiftDay({ y: cursor.y, m: cursor.m, d: 1 }, index - startDay),
  )
  const weeks = Array.from({ length: gridCount / 7 }, (_, row) => cells.slice(row * 7, row * 7 + 7))
  const decade = Math.floor(cursor.y / 10) * 10
  const years = Array.from({ length: 10 }, (_, index) => decade + index)

  return (
    <div className="contract-field date-picker" ref={root}>
      <div className="date-picker-row">
        <label htmlFor={id}>
          <span>{label}</span>
          <input
            id={id}
            type="text"
            inputMode="numeric"
            maxLength={10}
            placeholder="YYYY-MM-DD"
            value={value}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? errorId : undefined}
            onChange={(event) => {
              onChange(event.target.value)
              if (open) setOpen(false)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && open) {
                event.preventDefault()
                event.stopPropagation()
                close(true)
              }
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                if (!open) expand()
              }
            }}
          />
        </label>
        <button
          type="button"
          className="outline icon"
          ref={trigger}
          aria-label="Open calendar"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={expand}
        >
          <CalendarDays aria-hidden="true" />
        </button>
        <button
          type="button"
          className="outline date-picker-clear"
          aria-label="Clear exam date"
          disabled={!value}
          onClick={() => {
            onChange('')
            if (open) setOpen(false)
          }}
        >
          Clear
        </button>
      </div>
      {problem && (
        <small className="settings-field-error" id={errorId}>
          {problem}
        </small>
      )}
      {open && (
        <div
          className="date-picker-pop"
          ref={pop}
          role="dialog"
          aria-label="Choose exam date"
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            event.stopPropagation()
            close(true)
          }}
        >
          <div className="date-picker-head">
            <button type="button" className="outline" aria-label={stepLabel(-1)} onClick={() => step(-1)}>
              ‹
            </button>
            {view === 'day' && (
              <button type="button" className="outline date-picker-title" onClick={() => setView('month')}>
                {MONTHS[cursor.m]} {cursor.y}
              </button>
            )}
            {view === 'month' && (
              <button type="button" className="outline date-picker-title" onClick={() => setView('year')}>
                {cursor.y}
              </button>
            )}
            {view === 'year' && (
              <span className="date-picker-title" aria-live="polite">
                {decade} – {decade + 9}
              </span>
            )}
            <button type="button" className="outline" aria-label={stepLabel(1)} onClick={() => step(1)}>
              ›
            </button>
          </div>

          {view === 'day' && (
            <div
              className="date-picker-grid"
              role="grid"
              aria-label={`${MONTHS[cursor.m]} ${cursor.y}`}
              onKeyDown={dayKeys}
            >
              <div role="row">
                {WEEKDAYS.map(([short, full]) => (
                  <span key={short} role="columnheader" aria-label={full}>
                    {short}
                  </span>
                ))}
              </div>
              {weeks.map((week, row) => (
                <div role="row" key={row}>
                  {week.map((date) => {
                    const key = iso(date)
                    const isSelected = key === selectedISO
                    const outside = date.m !== cursor.m
                    return (
                      <div role="gridcell" key={key} aria-selected={isSelected}>
                        <button
                          type="button"
                          data-date={key}
                          className={
                            [isSelected ? 'picked' : '', outside ? 'other' : '', key === todayISO ? 'today' : '']
                              .filter(Boolean)
                              .join(' ') || undefined
                          }
                          aria-label={dayLabel(date)}
                          aria-pressed={isSelected}
                          aria-current={key === todayISO ? 'date' : undefined}
                          tabIndex={key === focusISO ? 0 : -1}
                          onClick={() => choose(date)}
                        >
                          {date.d}
                        </button>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          )}

          {view === 'month' && (
            <div
              className="date-picker-zoom"
              role="group"
              aria-label="Choose month"
              onKeyDown={monthKeys}
            >
              {MONTHS.map((name, index) => (
                <button
                  type="button"
                  key={name}
                  data-month={index}
                  className={index === cursor.m ? 'picked' : undefined}
                  aria-pressed={index === cursor.m}
                  tabIndex={index === cursor.m ? 0 : -1}
                  onClick={() => chooseMonth(index)}
                >
                  {name}
                </button>
              ))}
            </div>
          )}

          {view === 'year' && (
            <div
              className="date-picker-zoom"
              role="group"
              aria-label={`Years ${decade} to ${decade + 9}`}
              onKeyDown={yearKeys}
            >
              {years.map((year) => (
                <button
                  type="button"
                  key={year}
                  data-year={year}
                  className={year === cursor.y ? 'picked' : undefined}
                  aria-pressed={year === cursor.y}
                  tabIndex={year === cursor.y ? 0 : -1}
                  onClick={() => chooseYear(year)}
                >
                  {year}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
