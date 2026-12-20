import { expect, test } from 'vitest'
import {
  harnessInstall,
  laneFor,
  laneModels,
  parseConnected,
  parseTeacherChoice,
  providerIssue,
  recommendedModel,
  switchOffer,
  switchTo,
} from '../src/app'
import { harnessModels, harnessOf, harnesses, modelInfo, teacherLanes, teacherModels } from '../src/contracts'

// ADR 15: each feature defaults to the lightest model on the learner's own plan that fits it.
test('each feature recommends the lightest model that fits it on every harness', () => {
  expect(laneModels({ harness: 'antigravity', models: {} })).toEqual({
    lesson: 'gemini-4-neon-medium',
    library: 'gemini-4-neon-medium',
    check: 'gemini-4-hydrogen-medium',
    chat: 'gemini-4-hydrogen-medium',
  })
  expect(laneModels({ harness: 'claude', models: {} })).toEqual({
    lesson: 'claude-sonnet-5-5',
    library: 'claude-sonnet-5-5',
    check: 'claude-haiku-5-5',
    chat: 'claude-haiku-5-5',
  })
  // Codex cannot read a subject folder without its shell, so folder lessons have no model.
  expect(recommendedModel('codex', 'library')).toBeUndefined()
  expect(recommendedModel('codex', 'lesson')).toBe('gpt-6.2-sol')
  expect(recommendedModel('codex', 'check')).toBe('gpt-6-luna')
  for (const harness of harnesses) {
    for (const lane of teacherLanes) {
      const pick = recommendedModel(harness, lane)
      if (!pick) continue
      const order = harnessModels(harness)
      const lighter = order.slice(0, order.indexOf(pick))
      // Nothing lighter on the same plan fits this feature.
      expect(lighter.filter((model) => modelInfo[model].fits.includes(lane))).toEqual([])
      expect(harnessOf(pick)).toBe(harness)
    }
  }
})

test('an override wins for its own feature and harness only', () => {
  const choice = parseTeacherChoice({ harness: 'claude', models: { lesson: 'claude-opus-5-5', check: 'gemini-4-neon-medium' } })
  expect(laneModels(choice)).toMatchObject({ lesson: 'claude-opus-5-5', library: 'claude-sonnet-5-5', check: 'claude-haiku-5-5' })
  // An override for a feature the harness cannot run is dropped.
  expect(laneModels(parseTeacherChoice({ harness: 'codex', models: { library: 'gpt-6.3-astra' } })).library).toBe('gpt-6.2-sol')
})

test('a learner who never chose keeps today’s models and a saved lesson choice survives', () => {
  // The first model still labels entries saved before a model was recorded.
  expect(teacherModels[0]).toBe('gemini-4-neon-medium')
  expect(parseTeacherChoice(undefined)).toEqual({ harness: 'antigravity', models: {} })
  expect(parseTeacherChoice('not json')).toEqual({ harness: 'antigravity', models: {} })
  expect(parseTeacherChoice({ harness: 'mystery', models: { lesson: 'gpt-9' } })).toEqual({ harness: 'antigravity', models: {} })
  // The single model picked in the old Setup carries over as the lesson choice.
  expect(laneModels(parseTeacherChoice(undefined, 'gemini-4-carbon-medium')).lesson).toBe('gemini-4-carbon-medium')
  expect(parseTeacherChoice(undefined, 'gemini-4-neon-medium')).toEqual({ harness: 'antigravity', models: {} })
})

test('each request names the feature, and each harness its own executable', () => {
  expect(laneFor({ check: true, folder: true })).toBe('check')
  expect(laneFor({ chat: true })).toBe('chat')
  expect(laneFor({ folder: true })).toBe('library')
  expect(laneFor({})).toBe('lesson')
  expect(harnessInstall('antigravity', 'managed')).toBe('managed')
  expect(harnessInstall('claude', 'managed')).toBe('claude')
  expect(harnessInstall('codex', 'local')).toBe('codex')
})

// When a plan runs out or signs out, the learner may switch to another plan they already
// connected. Prentis offers it; it never switches by itself (ADR 15).
test('a quota or sign-out failure offers another connected harness at that feature’s recommendation', () => {
  expect(providerIssue('Out of quota: your plan has no usage left for this teacher right now.')).toBe('quota')
  expect(providerIssue('Signed out: sign in to this teacher again in Teacher settings.')).toBe('signedOut')
  expect(providerIssue('The teacher could not finish. Check sign-in, quota and connection, then retry.')).toBeUndefined()
  expect(providerIssue(new Error('Out of quota'))).toBeUndefined()
  const gemini = { harness: 'antigravity', models: { lesson: 'gemini-4-carbon-medium' } } as const
  // Only a plan the learner already connected is offered, never the one that failed.
  expect(switchOffer(gemini, [], 'lesson')).toBeUndefined()
  expect(switchOffer(gemini, ['antigravity'], 'lesson')).toBeUndefined()
  expect(switchOffer(gemini, ['antigravity', 'codex', 'claude'], 'check')).toEqual({ harness: 'claude', model: 'claude-haiku-5-5' })
  expect(switchOffer(gemini, ['codex'], 'lesson')).toEqual({ harness: 'codex', model: 'gpt-6.2-sol' })
  // A plan that can't run the feature is skipped.
  expect(switchOffer(gemini, ['codex'], 'library')).toBeUndefined()
  // Accepting the offer starts the new plan on its recommendations, not the old overrides.
  expect(switchTo(gemini, 'claude')).toEqual({ harness: 'claude', models: {} })
})

test('the connected list only ever names known harnesses', () => {
  expect(parseConnected('["codex","mystery","antigravity"]')).toEqual(['antigravity', 'codex'])
  expect(parseConnected('{')).toEqual([])
  expect(parseConnected(null)).toEqual([])
})
