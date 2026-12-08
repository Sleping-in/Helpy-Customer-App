import { File, Paths } from 'expo-file-system'
import { Platform } from 'react-native'

type CacheEntry = { at: number; value: unknown }
type StoredCache = Record<string, CacheEntry>

const STORAGE_KEY = 'helpy-api-cache-v1'
const CACHE_FILE = 'helpy-api-cache-v1.json'
const MAX_ENTRIES = 40
const memory = new Map<string, CacheEntry>()
const pending = new Map<string, Promise<unknown>>()
const persistentKeys = new Set<string>()
let hydrated: Promise<void> | undefined
let persistTimer: ReturnType<typeof setTimeout> | undefined
let generation = 0

function cacheFile() {
  return new File(Paths.cache, CACHE_FILE)
}

function parseStored(value: string | null): StoredCache {
  if (!value) return {}
  try {
    const parsed = JSON.parse(value) as unknown
    return parsed && typeof parsed === 'object' ? parsed as StoredCache : {}
  } catch {
    return {}
  }
}

async function hydrate() {
  const expectedGeneration = generation
  hydrated ??= (async () => {
    try {
      const stored = Platform.OS === 'web'
        ? globalThis.localStorage?.getItem(STORAGE_KEY) ?? null
        : cacheFile().exists ? await cacheFile().text() : null
      const storedEntries = Object.entries(parseStored(stored))
      const entries = storedEntries
        .filter(([key, entry]) => !key.startsWith('home:') && entry && Number.isFinite(entry.at))
        .sort(([, first], [, second]) => second.at - first.at)
        .slice(0, MAX_ENTRIES)
      if (expectedGeneration !== generation) return
      for (const [key, entry] of entries) {
        memory.set(key, entry)
        persistentKeys.add(key)
      }
      if (storedEntries.some(([key]) => key.startsWith('home:'))) writeStoredCache()
    } catch {
      // Cache failures must never block API requests.
    }
  })()
  await hydrated
}

function trimMemory() {
  if (memory.size <= MAX_ENTRIES) return
  const oldest = [...memory.entries()].sort(([, first], [, second]) => first.at - second.at)
  oldest.slice(0, memory.size - MAX_ENTRIES).forEach(([key]) => {
    memory.delete(key)
    persistentKeys.delete(key)
  })
}

function writeStoredCache() {
  try {
    const stored: StoredCache = {}
    persistentKeys.forEach(key => {
      const entry = memory.get(key)
      if (entry) stored[key] = entry
    })
    const value = JSON.stringify(stored)
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(STORAGE_KEY, value)
    else cacheFile().write(value)
  } catch {
    // A storage quota or filesystem issue should not affect the screen.
  }
}

function persist() {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    persistTimer = undefined
    writeStoredCache()
  }, 250)
}

function remember(key: string, value: unknown, keepOnDisk: boolean) {
  memory.set(key, { at: Date.now(), value })
  if (keepOnDisk) persistentKeys.add(key)
  else persistentKeys.delete(key)
  trimMemory()
  if (keepOnDisk) persist()
}

function refresh<T>(key: string, loader: () => Promise<T>, keepOnDisk: boolean): Promise<T> {
  const existing = pending.get(key) as Promise<T> | undefined
  if (existing) return existing
  const expectedGeneration = generation
  const task = loader().then(value => {
    if (expectedGeneration !== generation) throw new Error('The session changed while loading.')
    if (pending.get(key) === task) remember(key, value, keepOnDisk)
    return value
  }).finally(() => {
    if (pending.get(key) === task) pending.delete(key)
  })
  pending.set(key, task)
  return task
}

export async function cachedResource<T>(key: string, ttlMs: number, loader: () => Promise<T>, options: {
  force?: boolean
  maxStaleMs?: number
  persist?: boolean
} = {}): Promise<T> {
  const expectedGeneration = generation
  await hydrate()
  if (expectedGeneration !== generation) throw new Error('The session changed while loading.')
  const entry = memory.get(key)
  const age = entry ? Date.now() - entry.at : Infinity
  if (!options.force && entry && age < ttlMs) return entry.value as T
  if (!options.force && entry && age < (options.maxStaleMs ?? ttlMs)) {
    void refresh(key, loader, Boolean(options.persist)).catch(() => undefined)
    return entry.value as T
  }
  return refresh(key, loader, Boolean(options.persist))
}

export async function clearApiCache() {
  generation += 1
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = undefined
  memory.clear()
  pending.clear()
  persistentKeys.clear()
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.removeItem(STORAGE_KEY)
    else {
      const file = cacheFile()
      if (file.exists) file.delete()
    }
  } catch {
    // Ignore unavailable storage.
  }
  hydrated = Promise.resolve()
}

export function invalidateApiCache(prefix: string) {
  let changed = false
  for (const key of pending.keys()) {
    if (key.startsWith(prefix)) pending.delete(key)
  }
  for (const key of memory.keys()) {
    if (!key.startsWith(prefix)) continue
    memory.delete(key)
    changed = persistentKeys.delete(key) || changed
  }
  if (changed) persist()
}
