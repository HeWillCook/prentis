import { createContext, useContext, type ReactNode } from 'react'

// The room's text-size factor is one clean value for JS-measured surfaces (sketch labels),
// so they stay in step with the root's --access-type CSS variable.
export const AccessScaleContext = createContext(1)

export function AccessScaleProvider({ scale, children }: { scale: number; children: ReactNode }) {
  return <AccessScaleContext.Provider value={scale}>{children}</AccessScaleContext.Provider>
}

export function useAccessScale() {
  return useContext(AccessScaleContext)
}
