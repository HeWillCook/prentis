// The native host assembles the teacher prompt from these ordered source
// sections: a core every subject gets, plus one group per pack. Tests that need
// the whole prompt assemble it the same way, in filename order, so there is no
// second hand-edited copy to drift.
const sources = import.meta.glob('../src-tauri/src/prompt/*.txt', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>

export const promptSections = Object.entries(sources)
  .sort(([left], [right]) => (left < right ? -1 : 1))
  .map(([path, text]) => {
    const name = path.split('/').at(-1) ?? ''
    const [, pack = 'core'] = name.split('__')
    return { pack, text }
  })

export const fullPrompt = promptSections.map((section) => section.text).join('')
