import { expect, test } from 'vitest'
import { commands, matchCommands, parseSlash } from './palette'

test('the one command list has /settings on ⌘, and it only changes the subject locally', () => {
  const settings = commands.find((c) => c.id === 'settings')
  expect(settings).toMatchObject({
    slash: 'settings',
    title: 'Subject settings',
    keys: '⌘,',
    uses: 'local',
  })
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
