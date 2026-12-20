import { Asterisk, Sparkle } from 'lucide-react'
import {
  effortNames,
  hasEffort,
  familyNames,
  modelEffort,
  modelFamily,
  modelMaker,
  teacherEfforts,
  teacherFamilies,
  teacherModel,
  type TeacherEffort,
  type TeacherFamily,
  type TeacherModel,
} from '../contracts'

const notes: Record<TeacherFamily, string> = {
  'gemini-4-hydrogen': 'The quickest Gemini. Thinks briefly.',
  'gemini-4-neon': 'Thinks at length, even on Quick.',
  'gemini-4-carbon': 'Answers at once on Quick. Thinks at length on Balanced.',
  'claude-sonnet-5-5': 'Writes fast. Drawings come through best on Thorough.',
}
const effortNotes: Record<TeacherEffort, string> = {
  low: 'Thinks briefly. The fastest replies from this teacher.',
  medium: 'Thinks before replying. The usual choice.',
  high: 'Thinks longest, for hard proofs. A reply can take a few minutes.',
}
// Relative time to a first drawing, from synthetic runs on December 13, 2026
// (live_model_latency). 4 is up to about 11 s, 3 up to 16 s, 2 up to about 33 s and 1 is over 40 s.
const speed: Record<TeacherModel, 1 | 2 | 3 | 4> = {
  'gemini-4-hydrogen-low': 4,
  'gemini-4-hydrogen-medium': 3,
  'gemini-4-hydrogen-high': 2,
  'claude-sonnet-5-5-low': 4,
  'claude-sonnet-5-5-medium': 4,
  'claude-sonnet-5-5-high': 2,
  'gemini-4-carbon-low': 3,
  'gemini-4-carbon-medium': 1,
  'gemini-4-neon-low': 2,
  'gemini-4-neon-medium': 1,
  'gemini-4-neon-high': 1,
}
const speedNames = { 4: 'Fastest', 3: 'Fast', 2: 'Steady', 1: 'Slow' } as const
const effortLevel = { low: 1, medium: 2, high: 3 } as const

// Three rising bars, filled up to the effort. Lucide's signal icons shrink to a dot at low.
export function EffortBars({ effort, className }: { effort: TeacherEffort; className?: string }) {
  return (
    <svg className={'effort-bars' + (className ? ' ' + className : '')} viewBox="0 0 16 16" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <rect key={i} x={1.5 + i * 5} y={10 - i * 4} width="3" height={4.5 + i * 4} rx="1"
          data-on={i < effortLevel[effort] || undefined} />
      ))}
    </svg>
  )
}

export function MakerGlyph({ model }: { model: TeacherModel }) {
  const claude = modelMaker(model) === 'Claude'
  const Glyph = claude ? Asterisk : Sparkle
  return <Glyph className="maker-glyph" data-maker={claude ? 'claude' : 'gemini'} aria-hidden="true" />
}

/** Composer and home buttons: who is teaching and how hard it thinks, without opening Setup. */
export function ModelBadge({ model }: { model: TeacherModel }) {
  return (
    <span className="model-badge">
      <MakerGlyph model={model} />
      <span>{familyNames[modelFamily(model)]}</span>
      <EffortBars effort={modelEffort(model)} className="effort-glyph" />
      <span className="model-badge-effort">{effortNames[modelEffort(model)]} reasoning</span>
    </span>
  )
}

function Speed({ model, id }: { model: TeacherModel; id: string }) {
  const level = speed[model]
  return (
    <span className="reply-speed" id={id}>
      <span className="speed-ticks" aria-hidden="true">
        {[1, 2, 3, 4].map((tick) => (
          <i key={tick} data-on={tick <= level || undefined} />
        ))}
      </span>
      <span className="speed-word">{speedNames[level]}</span>
    </span>
  )
}

export function ModelPicker({
  model,
  disabled,
  change,
}: {
  model: TeacherModel
  disabled: boolean
  change: (next: TeacherModel) => void
}) {
  const family = modelFamily(model)
  const effort = modelEffort(model)
  return (
    <div className="model-picker">
      <fieldset className="teacher-options" role="radiogroup" aria-label="Teacher" disabled={disabled}>
        <legend>Teacher</legend>
        <div className="teacher-list">
        {teacherFamilies.map((option) => {
          const candidate = teacherModel(option, effort)
          const id = 'teacher-' + option
          return (
            <label className="teacher-option" key={option} data-selected={option === family || undefined}>
              <input
                type="radio"
                name="teacher-family"
                value={option}
                checked={option === family}
                onChange={() => change(candidate)}
                aria-labelledby={id + '-name'}
                aria-describedby={id + '-note ' + id + '-speed'}
              />
              <MakerGlyph model={candidate} />
              <span className="teacher-text">
                <strong id={id + '-name'}>{familyNames[option]}</strong>
                <small id={id + '-note'}>{notes[option]}</small>
              </span>
              <Speed model={candidate} id={id + '-speed'} />
            </label>
          )
        })}
        </div>
      </fieldset>
      <fieldset className="effort-options" role="radiogroup" aria-label="Reasoning" disabled={disabled}>
        <legend>Reasoning</legend>
        <div className="effort-segments">
          {teacherEfforts.map((option) => {
            const offered = hasEffort(family, option)
            return (
              <label key={option} data-selected={option === effort || undefined} data-unavailable={!offered || undefined}
                title={offered ? undefined : familyNames[family] + ' has no ' + effortNames[option] + ' setting'}>
                <input
                  type="radio"
                  name="teacher-effort"
                  value={option}
                  disabled={!offered}
                  checked={option === effort}
                  onChange={() => change(teacherModel(family, option))}
                />
                <EffortBars effort={option} />
                {effortNames[option]}
              </label>
            )
          })}
        </div>
        <small aria-live="polite">{effortNotes[effort]}</small>
      </fieldset>
    </div>
  )
}
