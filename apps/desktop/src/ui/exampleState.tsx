import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

// Dev-only examples remember their state for the app session, keyed by the check that shows
// them, so stepping to another check and back finds your edits where you left them. Reset
// forgets one check's state. Outside a scope (tests, a bare render) this is plain useState.

const memory = new Map<string, unknown>()
const Scope = createContext<string | undefined>(undefined)

export function ExampleScope({ id, children }: { id: string; children: ReactNode }) {
  return <Scope.Provider value={id}>{children}</Scope.Provider>
}

export function forgetExample(id: string) {
  for (const key of [...memory.keys()]) if (key.startsWith(`${id}\u0000`)) memory.delete(key)
}

export function useExampleState<T>(slot: string, init: () => T): [T, (next: T) => void] {
  const scope = useContext(Scope)
  const key = scope === undefined ? undefined : `${scope}\u0000${slot}`
  const [value, setValue] = useState<T>(() =>
    key !== undefined && memory.has(key) ? (memory.get(key) as T) : init(),
  )
  const set = useCallback(
    (next: T) => {
      if (key !== undefined) memory.set(key, next)
      setValue(next)
    },
    [key],
  )
  return [value, set]
}
