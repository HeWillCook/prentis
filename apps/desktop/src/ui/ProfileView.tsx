import { useEffect, useRef, useState } from 'react'
import type { LearnerProfile, StudioPort } from '../contracts'
import { Modal } from './StudySetup'

// How this learner learns, across subjects. The learner can always read, fix or remove it.
export function ProfileView({
  port,
  close,
  changed,
}: {
  port: StudioPort
  close: () => void
  changed?: (profile: LearnerProfile) => void
}) {
  const [profile, setProfile] = useState<LearnerProfile>()
  const [error, setError] = useState('')
  const latest = useRef<LearnerProfile | undefined>(undefined)
  useEffect(() => {
    let active = true
    void port.loadProfile?.().then(
      (loaded) => {
        if (!active) return
        latest.current = loaded
        setProfile(loaded)
      },
      () => {
        if (active) setError('Couldn’t open your profile.')
      },
    )
    return () => {
      active = false
    }
  }, [port])
  async function save(change: (current: LearnerProfile) => LearnerProfile) {
    const base = latest.current
    if (!base) return
    const next = change(base)
    latest.current = next
    setError('')
    try {
      await port.saveProfile?.(next)
      setProfile(next)
      changed?.(next)
    } catch {
      latest.current = base
      setError('Couldn’t save your profile. Your notes are unchanged.')
    }
  }
  return (
    <Modal title="Your profile" close={close}>
      <p>How you learn best, shared across your subjects. It never holds what you studied.</p>
      {!profile ? (
        !error && <p>Loading…</p>
      ) : !profile.notes.length ? (
        <p>Nothing yet. Your teacher adds a note when it learns what helps you.</p>
      ) : (
        <ul className="profile-notes">
          {profile.notes.map((note) => (
            <li key={note.id}>
              <input
                aria-label="Profile note"
                defaultValue={note.text}
                maxLength={160}
                onBlur={(e) => {
                  const text = e.target.value.trim()
                  if (!text || text === note.text) {
                    e.target.value = note.text
                    return
                  }
                  if (/[$\\]/.test(text)) {
                    e.target.value = note.text
                    setError('Notes can’t contain $ or \\ characters.')
                    return
                  }
                  void save((current) => ({
                    ...current,
                    notes: current.notes.map((n) =>
                      n.id === note.id ? { ...n, text, kind: 'said', updated: Date.now() } : n,
                    ),
                  }))
                }}
              />
              <small>
                {note.kind === 'said' ? 'You said' : 'Observed'}
                {note.basis ? ' · ' + note.basis : ''}
              </small>
              <button onClick={() => void save((current) => ({ ...current, notes: current.notes.filter((n) => n.id !== note.id) }))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  )
}
