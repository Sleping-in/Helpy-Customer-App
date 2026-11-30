import * as SecureStore from 'expo-secure-store'
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { Platform, type ViewStyle } from 'react-native'
import { arabic } from './arabic'

export type AppLanguage = 'en' | 'ar'
type MessageValues = Record<string, string | number>

const KEY = 'helpy_app_language'
const listeners = new Set<() => void>()
let language: AppLanguage = 'en'
let loading: Promise<AppLanguage> | undefined

function getSnapshot() {
  return language
}

export function currentAppLanguage() {
  return language
}

export function appText(locale: AppLanguage, text: string, values?: MessageValues) {
  const message = locale === 'ar' ? arabic[text] ?? text : text
  return values ? message.replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match)) : message
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function publish(next: AppLanguage) {
  if (next === language) return
  language = next
  listeners.forEach(listener => listener())
}

export function getAppLanguage() {
  loading ??= (async () => {
    const stored = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY)
    if (stored === 'ar' || stored === 'en') publish(stored)
    return language
  })().catch(() => language)
  return loading
}

export async function saveAppLanguage(next: AppLanguage) {
  await getAppLanguage()
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, next)
  else await SecureStore.setItemAsync(KEY, next)
  loading = Promise.resolve(next)
  publish(next)
}

export function useAppLanguage() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  useEffect(() => { void getAppLanguage() }, [])
  const t = useCallback((text: string, values?: MessageValues) => appText(current, text, values), [current])
  const rtl = current === 'ar'
  const direction: ViewStyle['direction'] = rtl ? 'rtl' : 'ltr'
  return { language: current, t, rtl, direction }
}
