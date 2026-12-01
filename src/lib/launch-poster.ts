import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import type { AppLanguage } from './app-language'
import { request } from './helpy-api'
import { hasUserSession } from './session'

export type LaunchPoster = {
  version: string
  title: string
  image: string
  target_type: 'none' | 'giveaway' | 'url'
  redirect_url: string | null
}

const versionPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const webUrlPattern = /^https?:\/\//i
const seen = new Set<string>()

export async function loadUnseenLaunchPoster(language: AppLanguage, signal: AbortSignal) {
  if (!await hasUserSession() || signal.aborted) return
  const poster = await request<LaunchPoster | []>('launch-poster', { language, signal })
  if (!poster || Array.isArray(poster) || !versionPattern.test(poster.version) || !webUrlPattern.test(poster.image)) return
  if (seen.has(poster.version)) return

  const key = `helpy_launch_poster_seen_${poster.version}`
  const stored = Platform.OS === 'web'
    ? globalThis.localStorage?.getItem(key)
    : await SecureStore.getItemAsync(key)
  if (stored === '1') {
    seen.add(poster.version)
    return
  }
  return poster
}

export async function rememberLaunchPoster(version: string) {
  if (seen.has(version)) return
  seen.add(version)
  const key = `helpy_launch_poster_seen_${version}`
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, '1')
  else await SecureStore.setItemAsync(key, '1')
}

export function launchPosterWebsite(poster: LaunchPoster) {
  if (poster.target_type === 'url' && poster.redirect_url && webUrlPattern.test(poster.redirect_url)) {
    return poster.redirect_url
  }
}
