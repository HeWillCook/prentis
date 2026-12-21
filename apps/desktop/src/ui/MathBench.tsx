import { useEffect, useRef, useState, useId, type ReactNode } from 'react'
import { ArrowRight, ChevronLeft, GripHorizontal, Pencil, RotateCcw, Sparkles } from 'lucide-react'
import { MathText } from './MathText'
import { seededShuffle } from './shuffle'
export { MathText } from './MathText'
import { MathEntry, formatMath } from './MathEntry'
import { BeatView } from './BeatView'
import { CanvasView,CanvasGuide } from './CanvasView'
import { useCheckpoint } from './Practice'
import { checkpoint, navigateWork, plotValues, trajectory, type SittingContext } from '../app'
import { Illustration } from './Illustration'
import { HaloText } from './HaloText'
import { SequenceFigure } from './ArtifactFigures'
import { blankWork, type Activity, type Work } from '../contracts'

type Change = (patch: Partial<Work>) => void
type Plot = Extract<Activity, { kind: 'plot' }>
type Field = Extract<Activity, { kind: 'ode' }>
const fmt = (x: number) => +x.toPrecision(5)
export function NumberField({
  highlight,
  primary,
  name,
  value,
  set,
  min,
  max,
  step = 0.1,
}: {
  primary?: boolean
  highlight?: boolean
  name: string
  value: number
  set: (n: number) => void
  min: number
  max: number
  step?: number
}) {
  const [text, edit] = useState(String(value))
  useEffect(() => edit(String(value)), [value])
  return (
    <label className={highlight ? 'teacher-point' : undefined}>
      {name}
      <input
        data-practice-field={primary || undefined}
        type="number"
        step={step}
        min={min}
        max={max}
        value={text}
        onBlur={() => edit(String(value))}
        onChange={(e) => {
          edit(e.target.value)
          const n = e.target.valueAsNumber
          if (n >= min && n <= max && (step !== 1 || Number.isInteger(n))) set(n)
        }}
      />
    </label>
  )
}

type FigureProps<T> = { point?: string | number; tool: T; work: Work; change: Change; identity: string }

function Plotter({ tool, work, change, identity, point }: FigureProps<Plot>) {
  const { family } = tool
  const { a, b, x, points, area, min, max, discrete, tail, sample, spread } = plotValues(tool, work)
  const left = tail === 'left'
  const peak = Math.max(...points.map((p) => p.y))
  const unit = 420 / (max - min + Number(discrete))
  const px = (v: number) => 40 + (v - min + Number(discrete) / 2) * unit
  const py = (y: number) => 180 - (154 * y) / peak
  const line = points.map((p) => px(p.x) + ',' + py(p.y)).join(' ')
  const label = 'P(' + (sample > 1 ? 'X̄' : 'X') + (left ? ' ≤ ' : ' > ') + fmt(x) + ') ≈ ' + area.toFixed(5)
  const edge = Math.min(460, Math.max(40, px(x)))
  const index = Math.min(
    points.length - 2,
    Math.max(0, Math.floor(((edge - 40) / 420) * (points.length - 1))),
  )
  const next = points[index + 1]!,
    prev = points[index]!
  const height = py(prev.y) + ((py(next.y) - py(prev.y)) * (edge - px(prev.x))) / (px(next.x) - px(prev.x))
  const shade = points
    .filter((p) => (left ? p.x < x : p.x > x))
    .map((p) => px(p.x) + ',' + py(p.y))
    .join(' ')
  const boundary = edge + ',' + height
  const normal = family === 'normal',
    binomial = family === 'binomial'
  return (
    <>
      <div className="study-line">
        <p className="study-stat">{label}</p>
        <select
          className={point === 'tail' ? 'teacher-point' : undefined}
          aria-label="Shaded tail"
          value={tail}
          onChange={(e) => change({ tail: e.target.value as 'left' | 'right' })}
        >
          <option value="left">At or below</option>
          <option value="right">Above</option>
        </select>
      </div>
      <div className="drawing-sheet math-graph">
        <Illustration
          identity={identity}
          viewBox="0 0 500 220"
          label={family + ' distribution. ' + label}
          note={'Shading shows probability ' + (left ? 'at or below' : 'above') + ' x.'}
        >
          {[0.25, 0.5, 0.75, 1].map((f) => (
            <line key={f} x1={40} x2={460} y1={py(f * peak)} y2={py(f * peak)} stroke="var(--line)" />
          ))}
          <g data-wash="">
            {discrete ? (
              points.map((p) => (
                <rect
                  key={p.x}
                  x={px(p.x) - unit * 0.41}
                  y={py(p.y)}
                  height={180 - py(p.y)}
                  width={unit * 0.82}
                  fill={p.x <= x === left ? 'var(--plot-fill, var(--action))' : 'var(--guide)'}
                />
              ))
            ) : (
              <>
                <polygon
                  points={
                    left
                      ? '40,180 ' + shade + ' ' + boundary + ' ' + edge + ',180'
                      : edge + ',180 ' + boundary + ' ' + shade + ' 460,180'
                  }
                  fill="var(--plot-fill, var(--action))"
                  opacity=".55"
                />
                <polyline points={line} stroke="var(--accent)" strokeWidth="2.8" fill="none" />
              </>
            )}
          </g>
          {x >= min && x <= max && (
            <line x1={px(x)} x2={px(x)} y1="18" y2="180" stroke="var(--amber)" strokeDasharray="4 3" />
          )}
          <path d="M40 180H460" stroke="var(--muted)" />
          {[min, (min + max) / 2, max].map((v) => (
            <HaloText key={v} x={px(v)} y={202} textAnchor="middle" fill="var(--muted)">
              {fmt(v)}
            </HaloText>
          ))}
        </Illustration>
      </div>
      <label>
        Cutoff x
        <input
          type="range"
          min={min}
          max={max}
          step={discrete ? 1 : (max - min) / 200}
          value={Math.max(min, Math.min(max, x))}
          onChange={(e) => change({ params: [a, b, +e.target.value] })}
        />
      </label>
      <div className="math-fields" key={family}>
        <NumberField
          highlight={point === 'a'}
          name={normal ? 'Mean μ' : binomial ? 'Trials n' : 'Rate λ'}
          value={a}
          min={normal ? -1000 : binomial ? 1 : 0.01}
          max={normal ? 1000 : 100}
          step={binomial ? 1 : 0.01}
          set={(v) => change({ params: [v, b, x] })}
        />
        {(normal || binomial) && (
          <NumberField
            highlight={point === 'b'}
            name={normal ? 'Std. dev. σ' : 'Chance p'}
            value={b}
            min={normal ? 0.01 : 0}
            max={normal ? 1000 : 1}
            step={0.01}
            set={(v) => change({ params: [a, v, x] })}
          />
        )}
        {normal && (
          <NumberField
            primary
            highlight={point === 'sample'}
            name="Sample n"
            value={sample}
            min={1}
            max={10000}
            step={1}
            set={(v) => change({ sample: v })}
          />
        )}
        <NumberField
          highlight={point === 'cutoff'}
          name="Cutoff x"
          value={x}
          min={-10000}
          max={10000}
          step={0.01}
          set={(v) => change({ params: [a, b, v] })}
        />
      </div>
      {normal && <p>Standard error σ/√n = {fmt(spread)}</p>}
      <small>The value includes tails beyond this view.</small>
    </>
  )
}

function SlopeField({ tool, work, change, identity, point }: FigureProps<Field>) {
  const [a, b, y0] = (work.params ?? [tool.a, tool.b, tool.initial]) as [number, number, number]
  const end = Math.min(5, 3 / Math.max(0.001, Math.abs(a)))
  const y1 = trajectory(a, b, y0, end)
  const padding = Math.max(1, Math.abs(y1 - y0) * 0.25)
  const lo = Math.min(y0, y1) - padding,
    hi = Math.max(y0, y1) + padding
  const Y = (y: number) => 185 - (162 * (y - lo)) / (hi - lo)
  const path = Array.from(
    { length: 101 },
    (_, i) => 65 + 4 * i + ',' + Y(trajectory(a, b, y0, (end * i) / 100)),
  ).join(' ')
  return (
    <>
      <p className="study-stat">
        y′ = {a}y {b < 0 ? '−' : '+'} {Math.abs(b)} &nbsp; · &nbsp; y(0) = {y0}
      </p>
      <div className="drawing-sheet math-graph">
        <Illustration
          identity={identity}
          viewBox="-25 0 525 220"
          label={'Solution from ' + y0 + ' to ' + fmt(y1) + ' over ' + fmt(end) + ' time units'}
          note="Each dash shows the local slope."
        >
          {Array.from({ length: 17 * 9 }, (_, i) => {
            const x = 65 + 25 * (i % 17),
              y = lo + ((hi - lo) * Math.floor(i / 17)) / 8
            const theta = Math.atan(((a * y + b) * end * 162) / (400 * (hi - lo)))
            const dx = 8 * Math.cos(theta),
              dy = -8 * Math.sin(theta)
            return (
              <line
                key={i}
                x1={x - dx}
                y1={Y(y) - dy}
                x2={x + dx}
                y2={Y(y) + dy}
                stroke="var(--muted)"
                opacity=".6"
              />
            )
          })}
          <path d="M65 20V185H465" stroke="var(--muted)" fill="none" />
          <g data-wash="">
            <polyline points={path} stroke="var(--accent)" strokeWidth="3" fill="none" />
            <circle cx="65" cy={Y(y0)} r="6" stroke="var(--accent)" fill="var(--plot-point, var(--amber))" />
          </g>
          <HaloText x={56} y={Y(y0) + 4} textAnchor="end" fill="var(--muted)">
            {fmt(y0)}
          </HaloText>
          <HaloText x={56} y={Y(y1) + 4} textAnchor="end" fill="var(--muted)">
            {Math.abs(Y(y1) - Y(y0)) > 18 ? fmt(y1) : ''}
          </HaloText>
          <HaloText x={64} y={209} fill="var(--muted)">
            0
          </HaloText>
          <HaloText x={465} y={209} textAnchor="end" fill="var(--muted)">
            t = {fmt(end)}
          </HaloText>
        </Illustration>
      </div>
      <div className="math-fields">
        <NumberField
          highlight={point === 'a'}
          name="Coefficient a"
          value={a}
          min={-5}
          max={5}
          set={(v) => change({ params: [v, b, y0] })}
        />
        <NumberField
          highlight={point === 'b'}
          name="Constant b"
          value={b}
          min={-1000}
          max={1000}
          set={(v) => change({ params: [a, v, y0] })}
        />
        <NumberField
          primary
          highlight={point === 'initial'}
          name="Initial y(0)"
          value={y0}
          min={-1000}
          max={1000}
          set={(v) => change({ params: [a, b, v] })}
        />
      </div>
      <p>
        Initial slope {fmt(a * y0 + b)}. At t = {fmt(end)}, y ≈ {fmt(y1)}.
      </p>
      <small>Change the starting value to follow another solution. The axes rescale.</small>
    </>
  )
}

export function MathBench({
  identity,
  tool,
  work,
  change,
  ask,
  point,mark,
  diagramVisit,
  explanation,
  explanationFigure,
  expandedFigure,
  hideStops,
  savedCheck,
  teacher,topic,cue,method,walking,
  spatial,
  separateWalkthrough,
  hideTitle,
  temporary,
  review,
  hint,
  nextExercise,
  subject,
}: {
  subject?: SittingContext
  hint?: { level: number; request: () => void }
  nextExercise?: () => void
  review?: boolean
  spatial?: boolean
  separateWalkthrough?: boolean
  hideTitle?: boolean
  point?: string | number
  mark?:number
  diagramVisit?: number
  explanation?: ReactNode
  explanationFigure?: ReactNode
  expandedFigure?: boolean
  hideStops?: boolean
  savedCheck?: { message: string; advance?: boolean }
  teacher?:ReactNode
  topic?:string
  cue?:string
  method?:ReactNode
  walking?:boolean
  temporary?: boolean
  identity: string
  tool: Activity
  work: Work
  change: Change
  ask?: (q: string) => void
}) {
  const group = useId()
  const list = tool.kind === 'steps' ? tool.steps : tool.kind === 'cards' ? tool.cards : undefined
  const item = tool.kind === 'canvas' ? tool.question : list?.[work.index]
  const quiz = tool.kind === 'quiz' ? tool : undefined
  const answered = work.input.trim()
  const response = (!!item || !!quiz) && (tool.kind !== 'canvas' || !!answered)
  const practice = useCheckpoint(
    checkpoint(tool, work, review ? 'review' : temporary ? 'example' : 'exercise'),
    work,
    response,
    !response || (!!answered && !answered.includes('□') && !work.shown),
    savedCheck,
  )
  const field = useRef<HTMLTextAreaElement>(null)
  const activeStepRef = useRef<HTMLDivElement>(null)
  const prevStep = useRef(work.index)
  useEffect(() => {
    if (tool.kind === 'steps' && work.index > prevStep.current) {
      activeStepRef.current?.scrollIntoView?.({ block: 'nearest', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    }
    prevStep.current = work.index
  }, [tool.kind, work.index])
  // No hint on a step the learner has already got right.
  const canHint = !work.shown && !practice.advance && !!hint && hint.level < 3 && practice.mode === 'Guided' && !temporary && !review
  const advanceRef = useRef<HTMLButtonElement>(null)
  // A help button that disappears keeps keyboard focus nearby: after Show step on the button that
  // advances, after the last hint on the answer, never on Show step, where another Enter would reveal it.
  const helpShape = useRef({ canHint, shown: work.shown })
  useEffect(() => {
    const was = helpShape.current
    helpShape.current = { canHint, shown: work.shown }
    if (was.canHint === canHint && was.shown === work.shown) return
    if (document.activeElement && document.activeElement !== document.body) return
    ;(work.shown || practice.advance ? advanceRef.current : field.current)?.focus()
  }, [canHint, work.shown, practice.advance])
  const hideExercise = !!walking && !separateWalkthrough
  if (tool.kind === 'beat') {
    return (
      <section className={'math-tool' + (spatial ? ' spatial-problem' : '')} data-tool="beat">
        {!hideTitle && (
          <div className="problem-head">
            <h2>
              <MathText>{tool.title}</MathText>
            </h2>
          </div>
        )}
        <BeatView
          identity={identity}
          tool={tool}
          work={work}
          topic={topic}
          point={point}
          mark={mark}
          temporary={temporary || review}
          canEscalate={false}
          subject={subject}
          change={change}
          ask={(q) => ask?.(q)}
          onEvidence={() => {}}
          onEscalate={() => {}}
          onNextBeat={nextExercise ? () => nextExercise() : undefined}
        />
      </section>
    )
  }
  return (
    <section className={'math-tool' + (spatial ? ' spatial-problem' : '')} data-tool={tool.kind}>
      <div className="problem-head">
        <div className="study-line" data-card-drag={spatial && !hideTitle ? 'problem' : undefined}>
          <small>
            {spatial && !hideTitle && <GripHorizontal className="card-grip" aria-hidden="true" />}
            {topic&&!list?<MathText>{topic}</MathText>:tool.kind === 'plot'
              ? tool.family + ' distribution'
              : tool.kind === 'ode'
                ? 'Slope field'
                : list
                  ? (tool.kind === 'steps' ? 'Step ' : 'Card ') + (work.index + 1) + ' of ' + list.length
                  : tool.kind === 'quiz'
                    ? 'Practice'
                    : tool.kind === 'path'
                      ? 'Suggested path'
                      : tool.kind === 'canvas'
                        ? 'Interactive model'
                        : 'Diagram'}
          </small>
          <button
            onClick={() =>
              change({
                ...blankWork,
                value: undefined,
                node: undefined,
                params: undefined,
                tail: undefined,
                sample: undefined,
                responses: undefined,
              })
            }
          >
            <RotateCcw /> Reset
          </button>
        </div>
        {!hideTitle && (
          <h2
            tabIndex={point === 'step' && !item ? -1 : undefined}
            className={point === 'step' && !item ? 'teacher-point' : undefined}
          >
            <MathText>{tool.title}</MathText>
          </h2>
        )}
      </div>
      <div className={'board-content' + (expandedFigure ? ' figure-expanded' : '')}>
      <div className="board-figure">
      {tool.kind === 'canvas' && (
        <CanvasView
          identity={identity}
          tool={tool}
          mark={mark}
          value={work.value ?? tool.control.start}
          point={point}
          ask={ask}
          change={(value) => change({ value })}
        />
      )}
      {tool.kind === 'plot' && (
        <Plotter identity={identity} tool={tool} work={work} change={change} point={point} />
      )}
      {tool.kind === 'ode' && (
        <SlopeField identity={identity} tool={tool} work={work} change={change} point={point} />
      )}
      {tool.kind === 'diagram' && (
        <SequenceFigure
          key={diagramVisit}
          selected={work.node}
          select={(node) => change({ node })}
          id={identity}
          highlight={typeof point === 'number' ? point : undefined}
          title={tool.title}
          steps={tool.nodes.map((node, i) => (
            <MathText key={i}>{node}</MathText>
          ))}
        />
      )}
      {tool.kind === 'path' && (
        <>
          <ol>
            {tool.topics.map((t, i) => (
              <li key={i}><MathText>{t}</MathText></li>
            ))}
          </ol>
        </>
      )}
      {explanationFigure}
      </div>
      <div className="board-instruction">
      {teacher}
      {tool.kind==='canvas'&&<CanvasGuide tool={tool} workValue={work.value} change={value=>change({value})} point={point} cue={cue} hideStops={hideStops}/>}
      {method}
      {!hideExercise && tool.kind === 'steps' && work.index > 0 && (
        <ol className="step-scratchpad" aria-label="Earlier steps">
          {tool.steps.slice(0, work.index).map((past, i) => {
            const saved = work.responses?.[String(i)]
            const pointed = point === i + 1
            return (
              <li
                key={i}
                tabIndex={pointed ? -1 : undefined}
                className={'past-step' + (pointed ? ' teacher-point' : '')}
              >
                {pointed && <Sparkles className="pointer-star" aria-hidden="true" />}
                <div className="past-step-head">
                  <small>Step {i + 1}</small>
                  <button
                    type="button"
                    className="edit-step"
                    aria-label={'Edit step ' + (i + 1)}
                    onClick={() => change(navigateWork(work, i))}
                  >
                    <Pencil aria-hidden="true" /> Edit
                  </button>
                </div>
                <p className="past-prompt">
                  <MathText>{past.ask}</MathText>
                </p>
                {saved?.input.trim() && (
                  <div className="past-answer">
                    <MathText>{formatMath(saved.input)}</MathText>
                  </div>
                )}
                {saved?.shown && (
                  <div className="past-why">
                    <MathText>{past.why}</MathText>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
      {!hideExercise&&item && (
        <div ref={activeStepRef} className={tool.kind === 'steps' && work.index > 0 ? 'active-step-prompt' : undefined}>
        <p
          tabIndex={point === 'step' || (tool.kind === 'steps' && point === work.index + 1) ? -1 : undefined}
          className={point === 'step' || (tool.kind === 'steps' && point === work.index + 1) ? 'teacher-point' : undefined}
        >
          <MathText>{item.ask}</MathText>
        </p>
        </div>
      )}
      {explanation}
      {tool.kind === 'diagram' && (
        <div className="study-line">
          <small>
            {work.node
              ? 'Selected for discussion · Step ' + work.node
              : 'Select a step to discuss it with your teacher.'}
          </small>
          {work.node && ask && (
            <button
              type="button"
              className="suggestion"
              onClick={() => ask('Explain step ' + work.node + ' (“' + tool.nodes[work.node! - 1] + '”): ')}
            >
              Ask about step {work.node}
            </button>
          )}
        </div>
      )}
      {!hideExercise&&!item && !quiz && tool.kind !== 'path' && practice.controls}
      {!hideExercise&&(item || quiz) && (
        <>
          {quiz?.choices ? (
            seededShuffle(quiz.choices, quiz.title).map((choice, i) => (
              <label className="math-option" key={`${i}:${choice}`}>
                <input
                  type="radio"
                  name={group}
                  onKeyDown={practice.onKeyDown}
                  disabled={work.shown}
                  checked={work.input === choice}
                  onChange={() => change({ input: choice })}
                />
                <MathText>{choice}</MathText>
              </label>
            ))
          ) : (
            <MathEntry rows={1}
              field={field}
              aria-keyshortcuts={practice.mode === 'Explore' ? undefined : 'Enter Shift+Enter'}
              onKeyDown={practice.onKeyDown}
              aria-label={temporary ? 'Example reasoning' : 'Your reasoning'}
              placeholder={
                practice.mode === 'Explore' ? 'Work privately…' : 'Your answer · Shift+Enter for a new line'
              }
              maxLength={2000}
              value={work.input}
              readOnly={work.shown}
              set={(input) => change({input})}
            />
          )}
          {!work.shown && practice.controls}
          {work.shown && (
            <div className="math-answer" role="status">
              {quiz && (
                <p>
                  <strong>
                    {quiz.choices && answered
                      ? answered === quiz.answer
                        ? 'Matches the key. '
                        : 'Compare your choice. '
                      : ''}
                    Suggested answer{' '}
                  </strong>
                  <MathText>{quiz.answer}</MathText>
                </p>
              )}
              <MathText>{item?.why ?? quiz!.why}</MathText>
            </div>
          )}
          <div className="study-line">
            {!!list && work.index > 0 && (
              <button onClick={() => change(navigateWork(work, work.index - 1))}>
                <ChevronLeft /> Back
              </button>
            )}
            {(work.shown || practice.advance) && list && work.index + 1 < list.length && (
              <button
                ref={advanceRef}
                className="primary"
                onClick={() => {
                  change(navigateWork(work, work.index + 1))
                  field.current?.focus()
                }}
              >
                {work.shown ? 'Next' : 'Next step'} <ArrowRight />
              </button>
            )}
            {(work.shown || practice.advance) && (!list || work.index + 1 >= list.length) && nextExercise && (
              <button ref={advanceRef} className="primary" onClick={nextExercise}>
                Next exercise <ArrowRight />
              </button>
            )}
            {canHint && (
              <button className="request-hint" onClick={hint!.request}>
                {hint.level ? 'Another hint' : 'Hint'}
              </button>
            )}
            {!work.shown && (
              <button
                className={practice.mode === 'Explore' ? 'primary' : 'text-link'}
                onClick={() => change({ shown: true })}
              >
                {tool.kind === 'cards' ? 'Flip card' : 'Show step'}
              </button>
            )}
          </div>

          {practice.mode === 'Explore' && <small>Explore privately. Reveal when ready.</small>}
        </>
      )}
      </div></div>
    </section>
  )
}
