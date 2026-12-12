import { useEffect, useState } from 'react'
import type { StudioPort, StoredMaterial } from '../contracts'

export function useMaterialSearch(port: StudioPort, id: string, sources: StoredMaterial[], search: string) {
  const query = search.trim()
  const legacy = sources.some((s) => !s.disk && s.count)
  const [result, set] = useState<{ query: string; hits: Map<string, number>; failed?: boolean }>()
  useEffect(() => {
    if (!query || !legacy) {
      set(undefined)
      return
    }
    let current = true
    const timer = window.setTimeout(() => {
      void port.findMaterials(id, query).then(
        (rows) => {
          if (current) set({ query, hits: new Map(rows.map((r) => [r.id, r.page])) })
        },
        () => {
          if (current) set({ query, hits: new Map(), failed: true })
        },
      )
    }, 200)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [query, id, port, sources, legacy])
  const hits = result?.query === query ? result.hits : undefined
  return {
    hits,
    status:
      !query || !legacy
        ? ''
        : !hits
          ? 'Searching materials…'
          : result?.failed
            ? 'Text search failed. Showing filename matches.'
            : '',
    files: sources.filter(
      (f) => !query || (f.disk?.path ?? f.name).toLowerCase().includes(query.toLowerCase()) || hits?.has(f.id),
    ),
  }
}
