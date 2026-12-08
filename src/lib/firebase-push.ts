import { PermissionsAndroid, Platform, TurboModuleRegistry } from 'react-native'
import { saveCustomerDeviceToken } from './helpy-api'
import { hasUserSession, readAccessToken } from './session'

type MessagingModule = typeof import('@react-native-firebase/messaging')
type PushClient = { sdk: MessagingModule; messaging: ReturnType<MessagingModule['getMessaging']>; platform: 'ios' | 'android' }
type Registration = { accessToken: string; token: string }
export type PushStatus = 'unavailable' | 'permission' | 'sign-in' | 'enabled'

let loadingClient: Promise<PushClient | undefined> | undefined
let registered: Registration | undefined
let pending: (Registration & { job: Promise<void> }) | undefined
let releasedSession: string | undefined

export function hasNativeFirebase() {
  return (Platform.OS === 'ios' || Platform.OS === 'android') &&
    TurboModuleRegistry.get('NativeRNFBTurboApp') !== null
}

export function loadPushClient() {
  const platform = Platform.OS
  if ((platform !== 'ios' && platform !== 'android') || !hasNativeFirebase()) return Promise.resolve(undefined)
  loadingClient ??= import('@react-native-firebase/messaging')
    .then(sdk => ({ sdk, messaging: sdk.getMessaging(), platform }))
    .catch(() => undefined)
  return loadingClient
}

async function pushAllowed({ sdk, messaging, platform }: PushClient, prompt: boolean) {
  if (platform === 'android') {
    if (Number(Platform.Version) < 33) return true
    const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
    return prompt ? await PermissionsAndroid.request(permission) === PermissionsAndroid.RESULTS.GRANTED
      : PermissionsAndroid.check(permission)
  }
  const status = prompt ? await sdk.requestPermission(messaging) : await sdk.hasPermission(messaging)
  return status === sdk.AuthorizationStatus.AUTHORIZED || status === sdk.AuthorizationStatus.PROVISIONAL
}

async function deviceToken({ sdk, messaging, platform }: PushClient) {
  if (platform === 'ios' && !messaging.isDeviceRegisteredForRemoteMessages) {
    await sdk.registerDeviceForRemoteMessages(messaging)
  }
  if (!messaging.isAutoInitEnabled) await sdk.setAutoInitEnabled(messaging, true)
  const token = await sdk.getToken(messaging)
  if (!token) throw new Error('Firebase didn’t return a notification token.')
  return token
}

export async function pushTokenForSignIn() {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    const client = await loadPushClient()
    if (!client || !await pushAllowed(client, false)) return ''
    // A delayed APNs response should not delay Helpy sign-in.
    return await Promise.race([
      deviceToken(client),
      new Promise<string>(resolve => { timeout = setTimeout(() => resolve(''), 1800) }),
    ])
  } catch {
    return ''
  } finally {
    if (timeout) clearTimeout(timeout)
  }
}

export function rememberPushRegistration(accessToken: string, token: string) {
  if (token) registered = { accessToken, token }
}

export async function syncPushRegistration(prompt = false): Promise<PushStatus> {
  const client = await loadPushClient()
  if (!client) return 'unavailable'
  const accessToken = await readAccessToken()
  if (!accessToken || accessToken === releasedSession || !await hasUserSession()) return 'sign-in'
  const allowed = await pushAllowed(client, prompt)
  const token = allowed ? await deviceToken(client) : ''
  if (accessToken === releasedSession || accessToken !== await readAccessToken()) return 'sign-in'
  if (registered?.accessToken === accessToken && registered.token === token) return allowed ? 'enabled' : 'permission'
  if (pending) {
    const same = pending.accessToken === accessToken && pending.token === token
    await pending.job.catch(error => { if (same) throw error })
    return same ? allowed ? 'enabled' : 'permission' : syncPushRegistration()
  }
  const job = saveCustomerDeviceToken(accessToken, client.platform, token).then(async () => {
    if (accessToken !== releasedSession && accessToken === await readAccessToken()) registered = { accessToken, token }
  }).finally(() => { if (pending?.job === job) pending = undefined })
  pending = { accessToken, token, job }
  await job
  return allowed ? 'enabled' : 'permission'
}

export async function releasePushRegistration() {
  releasedSession = await readAccessToken() ?? undefined
  registered = undefined
  await pending?.job.catch(() => undefined)
  const client = await loadPushClient()
  if (!client) return
  if (client.messaging.isAutoInitEnabled) {
    await client.sdk.setAutoInitEnabled(client.messaging, false)
    await client.sdk.deleteToken(client.messaging)
  }
}
