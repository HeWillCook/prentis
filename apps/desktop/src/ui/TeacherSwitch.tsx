import { ArrowRightLeft } from 'lucide-react'
import {
  laneFor,
  providerIssue,
  switchOffer,
  type LaneModels,
  type ProviderIssue,
  type TeacherChoice,
} from '../app'
import { harnessInfo, modelNames, type Harness, type TeacherLane, type TeacherModel } from '../contracts'
import { HarnessMark } from './HarnessMark'
import './teacher-setup.css'

/** What a study room knows about the teacher: the choice, each feature's model and the plans connected. */
export type RoomTeacher = {
  choice: TeacherChoice
  lanes: LaneModels
  connected: readonly Harness[]
  switchTo: (harness: Harness) => void
}
/** `harness` is the teacher that failed, so an offer goes away once the learner is on another one. */
export type TeacherTrouble = { issue: ProviderIssue; lane: TeacherLane; harness: Harness }

/** The model a request names: the room's choice for that feature, or the single model older callers pass. */
export function laneModel(
  teacher: RoomTeacher | undefined,
  fallback: TeacherModel,
  request: { check?: boolean; chat?: boolean; folder?: boolean },
): TeacherModel {
  return teacher ? teacher.lanes[laneFor(request)] : fallback
}

/** A plan problem the host named, as plain words for the turn. Anything else keeps the room's own message. */
export function teacherTrouble(
  problem: unknown,
  teacher: RoomTeacher | undefined,
  request: { check?: boolean; chat?: boolean; folder?: boolean },
): { trouble: TeacherTrouble; message: string } | undefined {
  const issue = providerIssue(problem)
  if (!issue || !teacher) return undefined
  const name = harnessInfo[teacher.choice.harness].name
  // A module chat question is already saved in its chat; a lesson question stays in the draft.
  const kept = request.chat ? 'Your question is saved in this chat' : 'Your draft is here'
  return {
    trouble: { issue, lane: laneFor(request), harness: teacher.choice.harness },
    message:
      issue === 'quota'
        ? `${name} says your plan has no usage left right now, so this question wasn’t answered. ${kept}, and everything on your desk still works.`
        : `${name} is signed out, so this question wasn’t answered. ${kept}. Sign in again from the teacher button on the home screen.`,
  }
}

/**
 * The one-click way onto another plan the learner already connected. A different provider is a
 * different subscription, so Prentis only offers it; the learner presses Send again themselves.
 */
export function TeacherSwitch({
  teacher,
  trouble,
  switched,
  again = 'Your draft is unchanged; press Send when you’re ready.',
}: {
  teacher: RoomTeacher
  trouble: TeacherTrouble
  switched: (message: string) => void
  /** What to do next after switching, for places that don't send a draft. */
  again?: string
}) {
  const offer = trouble.harness === teacher.choice.harness && switchOffer(teacher.choice, teacher.connected, trouble.lane)
  if (!offer) return null
  const info = harnessInfo[offer.harness]
  return (
    <div className="teacher-switch" role="group" aria-label="Use another teacher">
      <HarnessMark harness={offer.harness} />
      <p>
        You’re also connected to {info.name} on your {info.plan}. It would use {modelNames[offer.model]} for this.
      </p>
      <button
        className="outline"
        onClick={() => {
          teacher.switchTo(offer.harness)
          switched(
            trouble.lane === 'chat'
              ? `Now using ${info.name}. Ask again in this chat when you’re ready.`
              : `Now using ${info.name}. ${again}`,
          )
        }}
      >
        <ArrowRightLeft /> Switch to {info.name}
      </button>
    </div>
  )
}
