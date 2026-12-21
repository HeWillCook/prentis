import { expect, test } from 'vitest'
import { commands, matchCommands, parseSlash } from './palette'

test('the one command list has /settings on ⌘, and it only changes the subject locally', () => {
  const settings = commands.find((c) => c.id === 'settings')
  expect(settings).toMatchObject({
    slash: 'settings',
    title: 'Subject settings and packs',
    keys: '⌘,',
    uses: 'local',
  })
})

test('⌘K finds the packs settings by name', () => {
  expect(matchCommands('packs').map((c) => c.id)).toContain('settings')
})

test('/settings is a command, not a message, and the composer can suggest it', () => {
  const slash = parseSlash('/settings')
  expect(slash.kind).toBe('command')
  if (slash.kind === 'command') expect(slash.command.id).toBe('settings')
  expect(matchCommands('set').map((c) => c.id)).toContain('settings')
})

test('no two commands share a slash name or a shortcut', () => {
  const slashes = commands.map((c) => c.slash)
  expect(new Set(slashes).size).toBe(slashes.length)
  const keys = commands.flatMap((c) => (c.keys ? [c.keys] : []))
  expect(new Set(keys).size).toBe(keys.length)
})

test('/errors and /watch open local views and never ask the teacher', () => {
  for (const [slash, id] of [
    ['errors', 'errors'],
    ['watch', 'watch'],
  ] as const) {
    const command = commands.find((c) => c.id === id)!
    expect(command).toMatchObject({ slash, uses: 'local' })
    const parsed = parseSlash('/' + slash)
    expect(parsed.kind).toBe('command')
    if (parsed.kind === 'command') expect(parsed.command.id).toBe(id)
  }
  expect(matchCommands('mistake').map((c) => c.id)).toContain('errors')
  expect(matchCommands('watch').map((c) => c.id)).toContain('watch')
})

test('/today opens the Today card locally, and its slash prefix wins over a title match', () => {
  const today = commands.find((c) => c.id === 'today')
  expect(today).toMatchObject({ slash: 'today', title: 'Today: your next step', uses: 'local' })
  // "Start today's review" contains the word "today", so the prefix match must come first.
  expect(matchCommands('today')[0]!.id).toBe('today')
})

test('a slash prefix still wins over a word in a title', () => {
  // "ba" also appears in "Find in your bank", but /back is a prefix match, and the slash
  // prefix rule (added with /today) ranks prefixes first. So "ba" reaches /back first; this
  // is the only place the pre-/today answer "find" changed, and the rule is the requirement.
  expect(matchCommands('ba')[0]!.id).toBe('back')
  expect(matchCommands('ba').map((c) => c.id)).toContain('find')
})

test('/mix [n], /sit <name> and /blind are local commands that pass their argument as plain text', () => {
  expect(commands.find((c) => c.id === 'mix')).toMatchObject({ slash: 'mix', uses: 'local', arg: 'n' })
  expect(commands.find((c) => c.id === 'sit')).toMatchObject({ slash: 'sit', uses: 'local', arg: 'name' })
  expect(commands.find((c) => c.id === 'blind')).toMatchObject({ slash: 'blind', uses: 'local' })

  expect(parseSlash('/mix')).toMatchObject({ kind: 'command', command: { id: 'mix' }, arg: '' })
  expect(parseSlash('/mix 8')).toMatchObject({ kind: 'command', command: { id: 'mix' }, arg: '8' })
  expect(parseSlash('/MIX   10')).toMatchObject({ kind: 'command', command: { id: 'mix' }, arg: '10' })
  expect(parseSlash('/sit')).toMatchObject({ kind: 'command', command: { id: 'sit' }, arg: '' })
  expect(parseSlash('/sit Midterm 2')).toMatchObject({
    kind: 'command',
    command: { id: 'sit' },
    arg: 'Midterm 2',
  })
  expect(parseSlash('/blind')).toMatchObject({ kind: 'command', command: { id: 'blind' }, arg: '' })
  expect(parseSlash('/blind ')).toMatchObject({ kind: 'command', command: { id: 'blind' }, arg: '' })

  expect(matchCommands('mix').map((c) => c.id)).toContain('mix')
  expect(matchCommands('sit').map((c) => c.id)).toContain('sit')
  expect(matchCommands('blind').map((c) => c.id)).toContain('blind')
})
