import { ArrowRight, CalendarDays, Activity as Pulse } from 'lucide-react'
import { useState } from 'react'
import { applyOverview, daysBetween, guidance, mainThread, overviewOf } from '../app'
import type { Overview as OverviewData, Subject } from '../contracts'
import { MathText } from './MathText'
import { localDay } from './clock'

type Props = {
  data: Subject
  edit: (patch: Partial<Subject>) => void
  go: (page: 'Learn') => void
  openParked: (parkId: string) => void
  // Withdrawing an open claim, with the same saved change and Undo as from the block itself.
  withdrawDispute?: (disputeId: string) => void
  // Fills the composer with a request; it never sends one.
  ask?: (text: string) => void
  showProfile?: () => void
}

function countdown(date: string, today: string) {
  const days = daysBetween(today, date)
  return days === 0 ? 'Today' : days === 1 ? '1 day left' : days + ' days left'
}

// What this subject is for and what's next, kept by the app and the teacher together.
export function Overview({ data, edit, go, openParked, withdrawDispute, ask, showProfile }: Props) {
  const today = localDay()
  const overview = overviewOf(data)
  const { steps, next } = guidance(data)
  const upcoming = overview?.dates.filter((d) => d.date >= today).toSorted((a, b) => a.date.localeCompare(b.date))[0]
  const watch = (data.struggles ?? []).filter((s) => s.status === 'active')
  const parked = data.parked ?? []
  // A claim stays reachable here even when its block is gone, so no dispute is ever stranded.
  const disputes = (data.keyDisputes ?? []).filter((d) => !d.resolution).toSorted((a, b) => b.at - a.at)
  const [allDisputes, showAllDisputes] = useState(false)
  const shownDisputes = allDisputes ? disputes : disputes.slice(0, 3)
  const claimPlace = (task: string) => {
    const last = (data.evidence ?? []).findLast((r) => r.task === task)
    const topic = last
      ? (steps.find((s) => s.id === last.topicId)?.topic ?? mainThread(data).entries[last.board]?.tool?.title)
      : undefined
    return { topic: topic ?? 'This question', step: last ? last.step + 1 : undefined }
  }
  const save = (patch: Partial<OverviewData>) => edit(applyOverview(data, patch).data)
  return (
    <section className="subject-overview" aria-label="Overview">
      {overview && (
        <div className="overview-head">
          <CalendarDays aria-hidden="true" />
          <strong>
            <MathText>{overview.title}</MathText>
          </strong>
          {upcoming && (
            <span>
              {' · '}
              {upcoming.label} {upcoming.date}
              <span data-time> · {countdown(upcoming.date, today)}</span>
            </span>
          )}
        </div>
      )}
      {!!overview?.dates.length && (
        <ul className="overview-list">
          {overview.dates.map((d, i) => (
            <li key={i}>
              <label>
                {d.label}
                <input
                  type="date"
                  value={d.date}
                  onChange={(e) => {
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) return
                    save({ dates: overview.dates.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)) })
                  }}
                />
              </label>
            </li>
          ))}
        </ul>
      )}
      {!!overview?.measures.length && (
        <ul className="overview-list">
          {overview.measures.map((m, i) => (
            <li key={i}>
              <span>{m.label}</span>
              <label>
                Target
                <input
                  maxLength={20}
                  value={m.target ?? ''}
                  onChange={(e) =>
                    save({ measures: overview.measures.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)) })
                  }
                />
              </label>
              <label>
                Best
                <input
                  maxLength={20}
                  value={m.best ?? ''}
                  onChange={(e) =>
                    save({ measures: overview.measures.map((x, j) => (j === i ? { ...x, best: e.target.value } : x)) })
                  }
                />
              </label>
            </li>
          ))}
        </ul>
      )}
      {!!overview?.materials.length && (
        <ul className="overview-list">
          {overview.materials.map((m, i) => (
            <li key={i}>
              <label>
                <input
                  type="checkbox"
                  checked={m.have}
                  onChange={(e) =>
                    save({ materials: overview.materials.map((x, j) => (j === i ? { ...x, have: e.target.checked } : x)) })
                  }
                />
                {m.label}
              </label>
            </li>
          ))}
        </ul>
      )}
      <section className="next-move">
        <Pulse />
        <div>
          <h2>
            <MathText>{next?.task ?? 'Plan your first lesson'}</MathText>
          </h2>
          <p>
            {next ? (
              <>
                <MathText>{data.journey?.reason ?? 'Pick up your saved work.'}</MathText>
                <span data-time> · {next.minutes} min</span>
              </>
            ) : (
              'Tell your teacher what you want to be able to do.'
            )}
          </p>
        </div>
        <button className="primary" onClick={() => go('Learn')}>
          {next ? 'Continue' : 'Plan together'} <ArrowRight />
        </button>
      </section>
      {!!watch.length && (
        <section className="overview-notes">
          <h2>Watch for</h2>
          <ul>
            {watch.map((s) => (
              <li key={s.id}>
                <MathText>{s.text}</MathText>
                <button
                  className="suggestion"
                  onClick={() =>
                    edit({
                      struggles: data.struggles!.map((x) => (x.id === s.id ? { ...x, status: 'dismissed' as const } : x)),
                    })
                  }
                >
                  Dismiss
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(!!parked.length || !!disputes.length) && (
        <section className="overview-notes">
          <h2>Come back to</h2>
          <ul>
            {parked.map((p) => (
              <li key={'p-' + p.id}>
                <span>
                  <MathText>{steps.find((s) => s.id === p.topicId)?.topic ?? 'Step ' + (p.step + 1)}</MathText>
                  <small>
                    {' · '}
                    {p.reason} · by {p.returnBy}
                  </small>
                </span>
                <button className="suggestion" onClick={() => openParked(p.id)}>
                  Open
                </button>
              </li>
            ))}
            {shownDisputes.map((d) => {
              const { topic, step } = claimPlace(d.task)
              return (
                <li key={'d-' + d.id} className="overview-claim">
                  <span>
                    <MathText>{topic}</MathText>
                    <small>
                      {' · '}
                      {step ? 'step ' + step + ' · ' : ''}key disputed
                      {d.note ? ': ' : ''}
                      {d.note && <MathText>{d.note}</MathText>}
                    </small>
                  </span>
                  <span className="dispute-actions">
                    <button
                      className="suggestion"
                      disabled={!withdrawDispute}
                      onClick={() => withdrawDispute?.(d.id)}
                    >
                      The key was right
                    </button>
                    <button
                      className="suggestion"
                      disabled={!ask}
                      onClick={() => ask?.(`Please check the key for this question: "${topic}". `)}
                    >
                      Ask the teacher to check
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>
          {!allDisputes && disputes.length > shownDisputes.length && (
            <button className="suggestion" onClick={() => showAllDisputes(true)}>
              and {disputes.length - shownDisputes.length} more
            </button>
          )}
        </section>
      )}
      {showProfile && (
        <button className="suggestion" onClick={showProfile}>
          Your profile
        </button>
      )}
    </section>
  )
}
