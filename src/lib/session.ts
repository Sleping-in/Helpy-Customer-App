import * as NativeSecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { clearApiCache } from './api-cache'
import { resetBookingSession } from './booking'
import { sandboxServerBookings } from './booking-config'

const localBrowserItems = new Map<string, string>()
const SecureStore = Platform.OS === 'web' && sandboxServerBookings ? {
  async getItemAsync(key: string) { return localBrowserItems.get(key) ?? null },
  async setItemAsync(key: string, value: string) { localBrowserItems.set(key, value) },
  async deleteItemAsync(key: string) { localBrowserItems.delete(key) },
} : NativeSecureStore

const ACCESS_TOKEN_KEY = 'helpy_access_token'
const SESSION_KIND_KEY = 'helpy_session_kind'
const SESSION_USER_ID_KEY = 'helpy_session_user_id'
const DEVICE_ID_KEY = 'helpy_device_id'
const SELECTED_ADDRESS_KEY = 'helpy_selected_address_id'
const SAVED_BUSINESSES_KEY = 'helpy_local_saved_business_ids'
const FIREBASE_CUSTOM_TOKEN_KEY = 'helpy_firebase_custom_token'
const FIREBASE_SESSION_KEY = 'helpy_firebase_session'
let accessTokenCache: string | null | undefined
let sessionKindCache: SessionKind | null | undefined
let sessionUserIdCache: string | null | undefined
let accessTokenLoading: Promise<string | null> | undefined
let sessionKindLoading: Promise<string | null> | undefined
let sessionUserIdLoading: Promise<string | null> | undefined

export type SessionKind = 'guest' | 'user'

export async function readAccessToken() {
  if (accessTokenCache !== undefined) return accessTokenCache
  accessTokenLoading ??= SecureStore.getItemAsync(ACCESS_TOKEN_KEY)
  try {
    accessTokenCache = await accessTokenLoading
  } finally {
    accessTokenLoading = undefined
  }
  return accessTokenCache
}

async function readSessionKind() {
  if (sessionKindCache !== undefined) return sessionKindCache
  sessionKindLoading ??= SecureStore.getItemAsync(SESSION_KIND_KEY)
  let value: string | null
  try {
    value = await sessionKindLoading
  } finally {
    sessionKindLoading = undefined
  }
  if (value === 'guest' || value === 'user') {
    sessionKindCache = value
  } else {
    sessionKindCache = null
  }
  return sessionKindCache
}

export async function hasUserSession() {
  const [token, kind] = await Promise.all([
    readAccessToken(),
    readSessionKind(),
  ])
  return Boolean(token && kind === 'user')
}

export async function readSessionUserId() {
  if (sessionUserIdCache !== undefined) return sessionUserIdCache
  sessionUserIdLoading ??= SecureStore.getItemAsync(SESSION_USER_ID_KEY)
  try {
    sessionUserIdCache = await sessionUserIdLoading
  } finally {
    sessionUserIdLoading = undefined
  }
  return sessionUserIdCache
}

export async function writeSession(token: string, kind: SessionKind, userId?: string) {
  await clearApiCache()
  await Promise.all([
    SecureStore.deleteItemAsync(FIREBASE_CUSTOM_TOKEN_KEY),
    SecureStore.deleteItemAsync(FIREBASE_SESSION_KEY),
  ])
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token),
    SecureStore.setItemAsync(SESSION_KIND_KEY, kind),
    userId ? SecureStore.setItemAsync(SESSION_USER_ID_KEY, userId) : SecureStore.deleteItemAsync(SESSION_USER_ID_KEY),
  ])
  accessTokenCache = token
  sessionKindCache = kind
  sessionUserIdCache = userId ?? null
  accessTokenLoading = undefined
  sessionKindLoading = undefined
  sessionUserIdLoading = undefined
  resetBookingSession()
}

export async function getOrCreateDeviceId() {
  const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY)
  if (existing) return existing

  const id = `native-${Date.now()}-${Math.random().toString(36).slice(2)}`
  await SecureStore.setItemAsync(DEVICE_ID_KEY, id)
  return id
}

export async function clearSession() {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(SESSION_KIND_KEY),
    SecureStore.deleteItemAsync(SESSION_USER_ID_KEY),
    SecureStore.deleteItemAsync(SELECTED_ADDRESS_KEY),
    SecureStore.deleteItemAsync(SAVED_BUSINESSES_KEY),
    SecureStore.deleteItemAsync(FIREBASE_CUSTOM_TOKEN_KEY),
    SecureStore.deleteItemAsync(FIREBASE_SESSION_KEY),
    clearApiCache(),
  ])
  accessTokenCache = null
  sessionKindCache = null
  sessionUserIdCache = null
  accessTokenLoading = undefined
  sessionKindLoading = undefined
  sessionUserIdLoading = undefined
  resetBookingSession()
}

export async function writeFirebaseCustomToken(token: string) {
  if (token.trim()) await SecureStore.setItemAsync(FIREBASE_CUSTOM_TOKEN_KEY, token)
}

export async function readFirebaseCustomToken() {
  return SecureStore.getItemAsync(FIREBASE_CUSTOM_TOKEN_KEY)
}

export async function clearFirebaseCustomToken() {
  return SecureStore.deleteItemAsync(FIREBASE_CUSTOM_TOKEN_KEY)
}

export async function writeFirebaseSession(value: string) {
  return SecureStore.setItemAsync(FIREBASE_SESSION_KEY, value)
}

export async function readFirebaseSession() {
  return SecureStore.getItemAsync(FIREBASE_SESSION_KEY)
}

export async function readSelectedAddressId() {
  return SecureStore.getItemAsync(SELECTED_ADDRESS_KEY)
}

export async function writeSelectedAddressId(id: string) {
  await SecureStore.setItemAsync(SELECTED_ADDRESS_KEY, id)
}

export async function readSavedBusinessIds(): Promise<string[]> {
  try {
    const stored = await SecureStore.getItemAsync(SAVED_BUSINESSES_KEY)
    const parsed: unknown = stored ? JSON.parse(stored) : []
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export async function writeSavedBusinessIds(ids: string[]) {
  await SecureStore.setItemAsync(SAVED_BUSINESSES_KEY, JSON.stringify(ids))
}
