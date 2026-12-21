import { Lightbulb, Maximize2, Minimize2, RefreshCw, SlidersHorizontal, X } from 'lucide-react'
import type { SavedHelp, Work } from '../contracts'
import { useCheckpoint } from './Practice'
import { comparisonCheckpoint, type SittingContext } from '../app'
import { Illustration } from './Illustration'
import { HaloText } from './HaloText'
import { comparison } from '../teaching-tools'
import { MathBench, MathText, NumberField } from './MathBench'
import { anotherWay } from './anotherWay'

type Edit = (patch: Partial<Work>) => void
const fmt = (n: number) => +n.toPrecision(7)

function Comparison({
  identity,
  base,
  start,
  value,
  change,
}: {
  identity: string
  base: NonNullable<SavedHelp['base']>
  start: number
  value: number
  change: (value: number) => void
}) {
  const { series, low, high, min, max } = comparison(base, value)
  const normal = base.kind === 'normal'
  const name = normal ? 'Sample size' : 'Initial value'
  const lower = normal
    ? 1
    : Math.max(-1000, Math.min(Math.floor(Math.min(base.initial, start) - 2), Math.floor(value)))
  const upper = normal
    ? Math.min(10000, Math.max(10, base.sample * 4, start * 2, value))
    : Math.min(1000, Math.max(Math.ceil(Math.max(base.initial, start) + 2), Math.ceil(value)))
  const left = normal ? 40 : 80
  const line = (x: number, y: number) =>
    left + ((460 - left) * (x - min)) / (max - min) + ',' + (157 - (135 * (y - low)) / (high - low))
  return (
    <>
      <div className="curve-key">
        {series.map(({ value, spread, slope, points }, i) => (
          <div key={i}>
            <strong>
              {normal ? 'n' : 'y(0)'} = {value}
            </strong>
            <small>
              {spread !== undefined
                ? 'Standard error ' + fmt(spread)
                : 'Initial slope ' + fmt(slope!) + ' · ends at ' + fmt(points.at(-1)!.y)}
            </small>
          </div>
        ))}
      </div>
      <div className="drawing-sheet math-graph">
        <Illustration
          identity={identity}
          viewBox="0 0 500 208"
          label={
            normal
              ? 'Two distributions with mean ' + base.mean + ' on the same scale'
              : 'Two solutions on the same time and value axes'
          }
        >
          <path d={`M${left} 22V157H460 M${(left + 460) / 2} 22V157`} stroke="var(--guide)" fill="none" />
          {!normal && (
            <>
              <HaloText x={74} y={25} textAnchor="end" fill="var(--muted)">
                {+high.toPrecision(3)}
              </HaloText>
              <HaloText x={74} y={156} textAnchor="end" fill="var(--muted)">
                {+low.toPrecision(3)}
              </HaloText>
            </>
          )}
          {series.map(({ points }, i) => (
            <g data-wash="" key={i}>
              <polyline
                points={points.map((p) => line(p.x, p.y)).join(' ')}
                stroke={i ? 'var(--mint)' : 'var(--clay)'}
                fill="none"
                strokeWidth="3"
                strokeDasharray={i ? undefined : '6 5'}
              />
            </g>
          ))}
          {[min, (min + max) / 2, max].map((v, i) => (
            <HaloText
              key={i}
              x={left + (i * (460 - left)) / 2}
              y={177}
              textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}
              fill="var(--muted)"
            >
              {fmt(v)}
            </HaloText>
          ))}
          <HaloText x={250} y={199} textAnchor="middle" fill="var(--muted)">
            {normal ? 'Sample mean' : 'Time'}
          </HaloText>
        </Illustration>
      </div>
      <input
        className="compare-range"
        type="range"
        aria-label={'Explore ' + name.toLowerCase()}
        min={lower}
        max={upper}
        step={normal ? 1 : 0.1}
        value={value}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
      <div className="math-fields compare-fields">
        <NumberField
          name={'Comparison ' + name.toLowerCase()}
          value={value}
          min={normal ? 1 : -1000}
          max={normal ? 10000 : 1000}
          step={normal ? 1 : 0.1}
          set={change}
        />
        <small>
          {normal
            ? 'Same population · mean ' + base.mean + ' · SD ' + base.sd
            : 'Same equation · y′ = ' + base.a + 'y ' + (base.b < 0 ? '− ' : '+ ') + Math.abs(base.b)}
        </small>
      </div>
    </>
  )
}

function DiscussComparison({ help, review }: { help: SavedHelp; review: boolean }) {
  return useCheckpoint(comparisonCheckpoint(help, review), help, false, true).controls
}

export function ExplanationView({
  review = false,
  identity,
  help,
  work,
  change,
  vary,
  dismiss,
  includeAnswer,
  ask,
  point,
  mark,
  hideStops,
  expanded,
  toggleExpand,
  subject,
}: {
  review?: boolean
  subject?: SittingContext
  identity: string
  help: SavedHelp
  work: Work
  change: Edit
  vary: (n: number) => void
  dismiss?: () => void
  includeAnswer?: () => void
  ask?: (q: string) => void
  point?: string | number
  mark?: number
  hideStops?: boolean
  expanded?: boolean
  toggleExpand?: () => void
}) {
  const { action, base, variation } = help
  return (
    <section className="explanation" aria-label="Teacher explanation" tabIndex={-1}>
      <div className="study-line">
        <strong>
          <Lightbulb aria-hidden="true" />{' '}
          {action.kind === 'compare' ? 'Compare' : action.kind === 'point' ? 'Look here' : 'Example'}
        </strong>
        {toggleExpand && (
          <button
            type="button"
            aria-pressed={expanded}
            title={expanded ? 'Show beside your work' : 'Expand visual'}
            onClick={toggleExpand}
          >
            {expanded ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
            {expanded ? 'Side by side' : 'Expand'}
          </button>
        )}
        {ask && (
          <>
            <button onClick={() => ask('Adjust this explanation. I’d like to change ')}>
              <SlidersHorizontal aria-hidden="true" />
              Adjust this
            </button>
            <button onClick={() => ask(anotherWay)}>
              <RefreshCw aria-hidden="true" />
              Try another way
            </button>
          </>
        )}
        {dismiss && (
          <button onClick={dismiss}>
            <X aria-hidden="true" />
            Dismiss
          </button>
        )}
      </div>
      {!(action.kind === 'demonstrate' && action.label.trim() === action.tool.title.trim()) && (
        <p className="help-label">
          <MathText>{action.label}</MathText>
        </p>
      )}
      {action.kind === 'demonstrate' && (
        <MathBench
          review={review}
          subject={subject}
          identity={identity}
          tool={action.tool}
          ask={ask}
          work={work}
          change={change}
          point={point}
          mark={mark}
          hideStops={hideStops}
          temporary
        />
      )}
      {includeAnswer && (
        <button className="suggestion" onClick={includeAnswer}>
          Include example answer
        </button>
      )}
      {action.kind === 'compare' && base && (
        <>
          <Comparison
            identity={identity}
            base={base}
            start={'sample' in action ? action.sample : action.initial}
            value={variation ?? ('sample' in action ? action.sample : action.initial)}
            change={vary}
          />
          <DiscussComparison help={help} review={review} />
        </>
      )}
    </section>
  )
}
