import { useEffect, useRef, useState, type FormEvent } from 'react'
import { amazonPrinciples, interviewCoverage, saveInterviewSettings, saveStory, storyOptions, storyReply } from '../app'
import type { InterviewData, InterviewStory } from '../contracts'
import type { InterviewEdit, InterviewSend } from './interviewActions'

type StoryDraft = {
  id: string; kind: InterviewStory['kind']; title: string; situation: string; task: string; actions: string; result: string
  principles: string[]; contribution: string; checks: string; change: string
}

const storyFields = [
  ['situation', 'Situation'], ['task', 'Task'], ['actions', 'Your actions'], ['result', 'Result and evidence'],
] as const
const genaiFields = [
  ['contribution', 'What the tool contributed'], ['checks', 'How you verified it'], ['change', 'What you would change'],
] as const

function draftOf(story?: InterviewStory): StoryDraft {
  return {
    id: story?.id ?? crypto.randomUUID(),
    kind: 'star', title: '', situation: '', task: '', actions: '', result: '', principles: [],
    contribution: '', checks: '', change: '', ...story,
  }
}

export function StoryBank({ data, edit, send }: { data: InterviewData; edit: InterviewEdit; send?: InterviewSend }) {
  const [query, search] = useState('')
  const [editing, setEditing] = useState<StoryDraft>()
  const [selected, select] = useState<string>()
  const [message, setMessage] = useState('')
  const coverage = interviewCoverage(data)
  const stories = data.stories.filter((story) => [story.title, ...story.principles].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const story = data.stories.find((item) => item.id === selected)

  function save(event: FormEvent) {
    event.preventDefault()
    if (!editing) return
    const { contribution, checks, change, ...draft } = editing
    const entry: InterviewStory = draft.kind === 'genai'
      ? { ...draft, kind: 'genai', contribution, checks, change } : { ...draft, kind: 'star' }
    if (!edit((live) => saveStory(live, entry))) {
      setMessage('Couldn’t save the story. Fill in every field and choose at least one principle.')
      return
    }
    select(entry.id)
    setEditing(undefined)
    setMessage('Story saved.')
  }

  return (
    <section className="interview-section">
      <h3>Story Bank</h3>
      <p>STAR {coverage.star} of {data.starTarget} · GenAI {coverage.genai} of {data.genaiTarget}</p>
      <details open={coverage.missing.length > 0 || undefined}>
        <summary>{coverage.missing.length ? `${coverage.missing.length} principles still need a story` : 'Every selected principle has a story'}</summary>
        <ul className="interview-principles">{coverage.missing.map((name) => <li key={name}>{name}</li>)}</ul>
      </details>
      <details>
        <summary>Principles and targets</summary>
        <StorySettings key={JSON.stringify([data.principles, data.starTarget, data.genaiTarget])} data={data}
          save={(settings) => {
            const saved = edit((live) => saveInterviewSettings(live, settings))
            setMessage(saved ? 'Principles and targets saved.' : 'Use up to 24 distinct principle names and targets from 0 to 30.')
          }} />
      </details>
      {editing ? (
        <form className="interview-form" onSubmit={save}>
          <label className="interview-field">Story title
            <input autoFocus required maxLength={120} value={editing.title}
              onChange={(event) => setEditing({ ...editing, title: event.target.value })} />
          </label>
          <label className="interview-field">Story type
            <select value={editing.kind} onChange={(event) => setEditing({ ...editing, kind: event.target.value === 'star' ? 'star' : 'genai' })}>
              <option value="star">STAR</option><option value="genai">GenAI</option>
            </select>
          </label>
          {[...storyFields, ...(editing.kind === 'genai' ? genaiFields : [])].map(([field, label]) => (
            <label key={field} className="interview-field">{label}
              <textarea required rows={2} maxLength={1000} value={editing[field]}
                onChange={(event) => setEditing({ ...editing, [field]: event.target.value })} />
            </label>
          ))}
          <fieldset className="interview-tags">
            <legend>Principles</legend>
            {data.principles.length === 0 && <p>Add a principle in Principles and targets.</p>}
            {data.principles.map((name) => (
              <label key={name}><input type="checkbox" checked={editing.principles.includes(name)}
                onChange={() => setEditing({ ...editing, principles: editing.principles.includes(name)
                  ? editing.principles.filter((item) => item !== name)
                  : [...editing.principles, name],
                })} /> {name}</label>
            ))}
          </fieldset>
          <div className="interview-actions">
            <button className="primary" type="submit">Save story</button>
            <button type="button" onClick={() => setEditing(undefined)}>Cancel edit</button>
          </div>
        </form>
      ) : (
        <>
          <button className="primary" type="button" onClick={() => {
            setMessage('')
            setEditing(draftOf())
          }}>Add story</button>
          {data.stories.length > 0 && (
            <label className="interview-field">Find a story
              <input value={query} onChange={(event) => search(event.target.value)} />
            </label>
          )}
          <ul className="interview-list">
            {stories.map((item) => <li key={item.id}><button type="button" aria-pressed={selected === item.id}
              onClick={() => select(item.id)}>{item.title}</button><span>{item.kind === 'star' ? 'STAR' : 'GenAI'}</span></li>)}
          </ul>
          {story && (
            <div className="interview-story">
              <h4>{story.title}</h4>
              <p>{story.principles.join(' · ')}</p>
              <dl>
                {storyFields.map(([field, label]) => <div key={field}><dt>{label}</dt><dd>{story[field]}</dd></div>)}
                {story.kind === 'genai' && genaiFields.map(([field, label]) => <div key={field}><dt>{label}</dt><dd>{story[field]}</dd></div>)}
              </dl>
              <button type="button" onClick={() => setEditing(draftOf(story))}>Edit story</button>
              <StoryDrill key={story.id} story={story} send={send} />
            </div>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  )
}

function StorySettings({ data, save }: { data: InterviewData; save: (settings: unknown) => void }) {
  const [principles, setPrinciples] = useState(data.principles.join('\n'))
  const [star, setStar] = useState(String(data.starTarget))
  const [genai, setGenai] = useState(String(data.genaiTarget))
  return <form className="interview-form" onSubmit={(event) => {
    event.preventDefault()
    save({ principles: principles.split('\n').map((name) => name.trim()).filter(Boolean), starTarget: Number(star), genaiTarget: Number(genai) })
  }}>
    <label className="interview-field">Principles, one per line
      <textarea rows={5} maxLength={2450} value={principles} onChange={(event) => setPrinciples(event.target.value)} />
    </label>
    <button type="button" onClick={() => setPrinciples(amazonPrinciples.join('\n'))}>Use Amazon Leadership Principles</button>
    <div className="interview-actions">
      <label className="interview-field">STAR target
        <input type="number" required min={0} max={30} value={star} onChange={(event) => setStar(event.target.value)} />
      </label>
      <label className="interview-field">GenAI target
        <input type="number" required min={0} max={30} value={genai} onChange={(event) => setGenai(event.target.value)} />
      </label>
    </div>
    <button className="primary" type="submit">Save principles and targets</button>
  </form>
}

function StoryDrill({ story, send }: { story: InterviewStory; send?: InterviewSend }) {
  const [answer, setAnswer] = useState('')
  const [followUp, setFollowUp] = useState<{ choice: string; text: string }>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const turn = useRef<AbortController>(null)
  useEffect(() => () => turn.current?.abort(), [])
  async function drill() {
    if (!send || turn.current) return
    const controller = new AbortController()
    turn.current = controller
    setPending(true)
    setError('')
    const focus = { scope: story.id, story, answer, options: storyOptions(story.kind === 'genai'), previous: followUp?.choice }
    try {
      const raw = await send('story', focus, controller.signal)
      if (controller.signal.aborted) return
      const text = storyReply(raw, story.kind === 'genai')
      if (text) {
        setFollowUp({ choice: raw.trim(), text })
        setAnswer('')
      } else setError('That reply was held back. Ask for another follow-up.')
    } catch (problem) {
      if (!controller.signal.aborted) setError(typeof problem === 'string' ? problem : 'The teacher didn’t answer. Try again.')
    } finally {
      turn.current = null
      setPending(false)
    }
  }

  return <div className="interview-turn">
    {send ? (
      <>
        <p>A follow-up shares this story and any rehearsal answer you enter below.</p>
        {followUp && <p className="interview-reply" role="status">{followUp.text}</p>}
        {followUp && <label className="interview-field">Rehearsal answer
          <textarea rows={3} maxLength={1200} value={answer} onChange={(event) => setAnswer(event.target.value)} />
        </label>}
        <button type="button" disabled={pending} onClick={() => void drill()}>Ask for a story follow-up</button>
      </>
    ) : <p>Teacher unavailable. Your story is ready to rehearse aloud.</p>}
    {pending && <p role="status">Waiting for a follow-up… <button type="button" onClick={() => turn.current?.abort()}>Stop</button></p>}
    {error && <p role="alert">{error}</p>}
  </div>
}
