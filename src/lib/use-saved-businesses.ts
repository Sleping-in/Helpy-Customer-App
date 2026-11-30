import { useEffect, useSyncExternalStore } from 'react'
import { readSavedBusinessIds, writeSavedBusinessIds } from './session'

let saved = { ids: [] as string[], loading: true }
let loadPromise: Promise<void> | undefined
let writes = Promise.resolve()
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function snapshot() {
  return saved
}

function publish(ids: string[]) {
  saved = { ids, loading: false }
  listeners.forEach(listener => listener())
}

function loadSavedBusinesses() {
  loadPromise ??= readSavedBusinessIds().catch(() => []).then(publish)
  return loadPromise
}

export function useSavedBusinesses() {
  const value = useSyncExternalStore(subscribe, snapshot, snapshot)
  useEffect(() => { void loadSavedBusinesses() }, [])

  const toggle = (id: string) => {
    const write = writes.then(async () => {
      await loadSavedBusinesses()
      const previous = saved.ids
      const next = previous.includes(id) ? previous.filter(value => value !== id) : [...previous, id]
      publish(next)
      try { await writeSavedBusinessIds(next) }
      catch (error) { publish(previous); throw error }
    })
    writes = write.catch(() => undefined)
    return write
  }

  return { ...value, toggle }
}
