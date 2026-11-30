import { Platform } from 'react-native'
import { getAppLanguage } from './app-language'
import { pushTokenForSignIn, rememberPushRegistration } from './firebase-push'
import { getOrCreateDeviceId, writeFirebaseCustomToken, writeSession } from './session'

const DEFAULT_API_BASE = 'https://admin.helpyapp.tech/api/v1'
const API_BASE = (process.env.EXPO_PUBLIC_HELPY_API_BASE || DEFAULT_API_BASE).replace(/\/$/, '')

export type OtpChannel = 'email' | 'sms'
export type VerifyRequest = {
  kind: 'login' | 'register'
  channel: OtpChannel
  email: string
  phone: string
  name?: string
}
export type SocialProvider = 'apple' | 'google'
type AuthProfile = {
  id?: number | string
  email?: string | null
  phone_number?: string | null
  firebaseToken?: string
  is_personal_info_required?: number | boolean | string
}
type Envelope<T> = {
  status?: boolean
  message?: string
  token?: string
  data?: T
}
type AuthSession = { token: string; profile?: AuthProfile; deviceToken?: string }

export class HelpyAuthError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfter?: number) {
    super(message)
  }
}

async function request<T>(path: string, form?: Record<string, string>, token?: string) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    language: await getAppLanguage(),
    lan: '25.2854',
    long: '51.5310',
  }
  if (token) headers.Authorization = `Bearer ${token}`
  if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded'

  const response = await fetch(`${API_BASE}/${path}`, {
    method: form ? 'POST' : 'GET',
    headers,
    body: form ? new URLSearchParams(form).toString() : undefined,
  }).catch(() => {
    throw new HelpyAuthError('Unable to connect to Helpy.', 0)
  })
  const payload = await response.json().catch(() => null) as Envelope<T> | null
  if (!response.ok || !payload?.status) {
    const retryAfter = Number(response.headers.get('Retry-After'))
    throw new HelpyAuthError(
      typeof payload?.message === 'string' ? payload.message : '',
      response.status,
      retryAfter > 0 ? retryAfter : undefined,
    )
  }
  return payload
}

export async function getOtpChannel(): Promise<OtpChannel> {
  try {
    const response = await request<{ value?: string }>('get-otp-type')
    return response.data?.value === 'email' ? 'email' : 'sms'
  } catch (error) {
    // The original customer API already accepts email as an explicit channel.
    if (error instanceof HelpyAuthError && error.status === 404) return 'email'
    throw error
  }
}

function otpFields(attempt: VerifyRequest) {
  return {
    phone_number: attempt.phone,
    email: attempt.email,
    user_type: 'user',
    otp_type: attempt.channel,
    type: attempt.kind,
  }
}

async function deviceFields() {
  return {
    device_id: await getOrCreateDeviceId(),
    device_type: Platform.OS === 'ios' ? 'ios' : 'android',
    device_token: await pushTokenForSignIn(),
  }
}

function asSession(payload: Envelope<AuthProfile>, deviceToken?: string): AuthSession {
  if (!payload.token) throw new HelpyAuthError('Helpy could not start your session. Try signing in again.', 200)
  return { token: payload.token, profile: payload.data, deviceToken }
}

export async function startVerification(attempt: VerifyRequest) {
  await request('otp-send', otpFields(attempt))
}

export async function finishVerification(attempt: VerifyRequest, code: string) {
  const fields = { ...otpFields(attempt), otp_code: code }
  if (attempt.kind === 'register') return asSession(await request<AuthProfile>('user-register', { ...fields, name: attempt.name ?? '' }))
  const device = await deviceFields()
  return asSession(await request<AuthProfile>('login', { ...fields, ...device }), device.device_token)
}

export async function socialSignIn(provider: SocialProvider, token: string, email: string, name: string) {
  const device = await deviceFields()
  const payload = await request<AuthProfile>('social-media-login', {
    ...device,
    user_type: 'user',
    social_type: provider,
    token,
    email,
    name: name || email.split('@')[0] || 'Helpy customer',
  })
  return asSession(payload, device.device_token)
}

export function contactDetailsRequired(session: AuthSession) {
  const required = session.profile?.is_personal_info_required
  const email = session.profile?.email?.trim().toLowerCase()
  return required === true || required === 1 || required === '1'
    || Boolean(session.profile && (!email || email.endsWith('@privaterelay.appleid.com') || !session.profile.phone_number?.trim()))
}

export async function saveSocialContact(session: AuthSession, email: string, phone: string) {
  await request('store-personal-info', { email, phone_number: phone }, session.token)
}

export async function activateAuthSession(session: AuthSession) {
  await writeSession(session.token, 'user', session.profile?.id?.toString())
  const language = await getAppLanguage()
  void request('user-language', { language }, session.token).catch(() => undefined)
  const firebaseToken = session.profile?.firebaseToken
  if (firebaseToken) await writeFirebaseCustomToken(firebaseToken).catch(() => undefined)
  if (session.deviceToken) rememberPushRegistration(session.token, session.deviceToken)
}
