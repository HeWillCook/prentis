import { useState } from 'react'

// Presentation preferences are local to this device and never enter a lesson snapshot.
export function usePreference<const T extends string>(name: string, choices: readonly [T, ...T[]]) {
  const key = 'prentis.' + name
  const [value, setValue] = useState<T>(() => {
    try {
      const saved =
        window.localStorage.getItem(key) ??
        window.localStorage.getItem('manywise.' + name) ??
        window.localStorage.getItem('learn.' + name)
      return choices.find(choice => choice === saved) ?? choices[0]
    } catch {
      return choices[0]
    }
  })

  function choose(next: T) {
    setValue(next)
    try {
      window.localStorage.setItem(key, next)
    } catch {
      // The setting still works for this session when storage is blocked.
    }
  }
  return [value, choose] as const
}
