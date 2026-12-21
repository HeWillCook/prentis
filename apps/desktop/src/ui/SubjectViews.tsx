import { useState } from 'react'
import { ArrowRight, FileText, GraduationCap, Route } from 'lucide-react'
import { blankWork, type Proposal, type Work } from '../contracts'
import type { SavedItem, SittingContext } from '../app'
import { MathBench, MathText } from './MathBench'
import { PracticeMode } from './Practice'
import { Modal } from './StudySetup'

const pages = [
  ['Learn', GraduationCap],
  ['Progress', Route],
  ['Library', FileText],
] as const
export type Page = (typeof pages)[number][0]

// The subject's three destinations sit together in the one top bar, next to its name.
export function SubjectTabs({
  page,
  go,
  disabled,
}: {
  page: Page
  go: (page: Page) => void
  disabled: boolean
}) {
  return (
    <nav aria-label="Subject" className="subject-tabs">
      {pages.map(([name, Icon]) => (
        <button
          key={name}
          type="button"
          disabled={disabled}
          onClick={() => go(name)}
          title={name}
          aria-label={name}
          aria-current={name === page ? 'page' : undefined}
          className={page === name ? 'thread-link key' : 'thread-link'}
        >
          <Icon />
          <span>{name}</span>
        </button>
      ))}
    </nav>
  )
}

export function ProposalView({
  plan,
  start,
  revise,
  disabled,
}: {
  plan: Proposal
  start: () => void
  revise: () => void
  disabled: boolean
}) {
  return (
    <section className="proposal">
      <small>Proposed path</small>
      <h2>
        <MathText>{plan.outcome}</MathText>
      </h2>
      <ol>
        {plan.steps.map((s, i) => (
          <li key={i} className={i + 1 === plan.next ? 'suggested' : ''}>
            <MathText>{s.topic}</MathText> <small data-time>{s.minutes} min</small>
          </li>
        ))}
      </ol>
      <strong>
        <MathText>{plan.steps[plan.next - 1]!.task}</MathText>
      </strong>
      <p>
        <MathText>{plan.reason}</MathText>
      </p>
      <div className="study-line">
        <button className="primary" onClick={start} disabled={disabled}>
          Start this step <ArrowRight />
        </button>
        <button disabled={disabled} onClick={revise}>
          Suggest a change
        </button>
      </div>
    </section>
  )
}

export function ReviewItem({
  subjectId,
  item,
  close,
  reuse,
  subject,
}: {
  subjectId: string
  item: SavedItem
  close: () => void
  reuse?: () => void
  subject?: SittingContext
}) {
  const [work, change] = useState<Work>(blankWork)
  return (
    <Modal title="Review activity" close={close}>
      <small>Practice copy · your saved work stays in Learn.</small>
      <PracticeMode />
      <MathBench
        review
        subject={subject}
        identity={'review:' + subjectId + ':' + item.key}
        tool={item.entry.tool!}
        work={work}
        change={(patch) => change({ ...work, ...patch })}
      />
      {reuse && (
        <button className="outline" onClick={reuse}>
          Use in Learn
        </button>
      )}
    </Modal>
  )
}
