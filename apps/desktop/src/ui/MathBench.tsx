import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, RotateCcw } from 'lucide-react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { navigateWork, plotValues, trajectory } from '../app'
import { Illustration } from './Illustration'
import { SequenceFigure } from './ArtifactFigures'
import { blankWork, type Activity, type Work } from '../contracts'

function Equation({ source }: { source: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current!
    try {
      katex.render(source, el, {
        trust: false,
        strict: 'error',
        maxSize: 10,
        maxExpand: 300,
        throwOnError: true,
      })
    } catch {
      el.textContent = source
    }
  }, [source])
  return <span className="formula" ref={ref} />
}
export function MathText({ children }: { children: string }) {
  return (
    <span className="math-copy">
      {children
        .split(/(\$\$?[^$]{1,1500}\$\$?)/g)
        .map((s, i) => (i % 2 ? <Equation key={i} source={s.replace(/^\$+|\$+$/g, '')} /> : s))}
    </span>
  )
}

type Change = (patch: Partial<Work>) => void
type Plot = Extract<Activity, { kind: 'plot' }>
type Field = Extract<Activity, { kind: 'ode' }>
const fmt = (x: number) => +x.toPrecision(5)
function NumberField({
  name,
  value,
  set,
  min,
  max,
  step = 0.1,
}: {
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
    <label>
      {name}
      <input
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

type FigureProps<T> = { tool: T; work: Work; change: Change; identity: string }

function Plotter({ tool, work, change, identity }: FigureProps<Plot>) {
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
            <text key={v} x={px(v)} y="202" textAnchor="middle">
              {fmt(v)}
            </text>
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
          name={normal ? 'Mean μ' : binomial ? 'Trials n' : 'Rate λ'}
          value={a}
          min={normal ? -1000 : binomial ? 1 : 0.01}
          max={normal ? 1000 : 100}
          step={binomial ? 1 : 0.01}
          set={(v) => change({ params: [v, b, x] })}
        />
        {(normal || binomial) && (
          <NumberField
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
            name="Sample n"
            value={sample}
            min={1}
            max={10000}
            step={1}
            set={(v) => change({ sample: v })}
          />
        )}
        <NumberField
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

function SlopeField({ tool, work, change, identity }: FigureProps<Field>) {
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
          <text x={56} y={Y(y0) + 4} textAnchor="end">
            {fmt(y0)}
          </text>
          <text x={56} y={Y(y1) + 4} textAnchor="end">
            {Math.abs(Y(y1) - Y(y0)) > 18 ? fmt(y1) : ''}
          </text>
          <text x="64" y="209">
            0
          </text>
          <text x="465" y="209" textAnchor="end">
            t = {fmt(end)}
          </text>
        </Illustration>
      </div>
      <div className="math-fields">
        <NumberField
          name="Coefficient a"
          value={a}
          min={-5}
          max={5}
          set={(v) => change({ params: [v, b, y0] })}
        />
        <NumberField
          name="Constant b"
          value={b}
          min={-1000}
          max={1000}
          set={(v) => change({ params: [a, v, y0] })}
        />
        <NumberField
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
}: {
  identity: string
  tool: Activity
  work: Work
  change: Change
  ask?: (q: string) => void
}) {
  const list = tool.kind === 'steps' ? tool.steps : tool.kind === 'cards' ? tool.cards : undefined
  const item = list?.[work.index]
  const quiz = tool.kind === 'quiz' ? tool : undefined
  const answered = work.input.trim()
  return (
    <section className="math-tool" data-tool={tool.kind}>
      <div className="study-line">
        <small>
          {tool.kind === 'plot'
            ? tool.family + ' distribution'
            : tool.kind === 'ode'
              ? 'Slope field'
              : list
                ? (tool.kind === 'steps' ? 'Step ' : 'Card ') + (work.index + 1) + ' of ' + list.length
                : tool.kind === 'quiz'
                  ? 'Practice · self-check'
                  : tool.kind === 'path'
                    ? 'Suggested path'
                    : 'Diagram'}
        </small>
        <button
          onClick={() =>
            change({
              ...blankWork,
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
      <h2>
        <MathText>{tool.title}</MathText>
      </h2>
      {tool.kind === 'plot' && <Plotter identity={identity} tool={tool} work={work} change={change} />}
      {tool.kind === 'ode' && <SlopeField identity={identity} tool={tool} work={work} change={change} />}
      {tool.kind === 'diagram' && (
        <SequenceFigure
          id={identity}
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
              <li key={i}>{t}</li>
            ))}
          </ol>
        </>
      )}
      {item && (
        <p>
          <MathText>{item.ask}</MathText>
        </p>
      )}
      {(item || quiz) && (
        <>
          {quiz?.choices ? (
            quiz.choices.map((choice, i) => (
              <label className="math-option" key={i}>
                <input
                  type="radio"
                  name="choice"
                  disabled={work.shown}
                  checked={work.input === choice}
                  onChange={() => change({ input: choice })}
                />
                <MathText>{choice}</MathText>
              </label>
            ))
          ) : (
            <textarea
              aria-label="Your reasoning"
              placeholder="Try it first, or reveal when ready…"
              maxLength={2000}
              value={work.input}
              readOnly={work.shown}
              onChange={(e) => change({ input: e.target.value })}
            />
          )}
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
            {!work.shown ? (
              <button className="primary" onClick={() => change({ shown: true })}>
                {quiz ? 'Compare answer' : tool.kind === 'cards' ? 'Flip card' : 'Reveal step'}
              </button>
            ) : list && work.index + 1 < list.length ? (
              <button className="primary" onClick={() => change(navigateWork(work, work.index + 1))}>
                Next <ArrowRight />
              </button>
            ) : (
              ask && (
                <button
                  className="primary"
                  onClick={() =>
                    ask(
                      'I’ve seen the suggested answer.' +
                        (answered ? ' My response was “' + work.input + '”.' : '') +
                        ' Help me check my understanding, then adapt the path and give me one next activity.',
                    )
                  }
                >
                  Plan my next step
                </button>
              )
            )}
          </div>
          {answered && ask && !work.shown && (
            <button
              className="suggestion"
              onClick={() =>
                ask('Please look at my reasoning here and give one targeted hint. My work: ' + work.input)
              }
            >
              Ask about my reasoning
            </button>
          )}
          <small>Self-check only. Asking and revealing leave your progress unchanged.</small>
        </>
      )}
    </section>
  )
}
