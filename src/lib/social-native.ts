import { Platform } from 'react-native'

const googleWebClient = process.env.EXPO_PUBLIC_HELPY_GOOGLE_WEB_CLIENT_ID
const googleIosClient = process.env.EXPO_PUBLIC_HELPY_GOOGLE_IOS_CLIENT_ID

export const googleConfigured = Boolean(googleWebClient && (
  Platform.OS === 'android' || (Platform.OS === 'ios' && googleIosClient)
))

function emailFromAppleToken(token: string) {
  // The server verifies the token. This field is only needed by its request validator.
  try {
    const claims = token.split('.')[1]
    const json = JSON.parse(atob(claims.replace(/-/g, '+').replace(/_/g, '/')))
    return typeof json.email === 'string' ? json.email : ''
  } catch {
    return ''
  }
}

export async function appleIdentity() {
  const apple = await import('expo-apple-authentication')
  try {
    const identity = await apple.signInAsync({
      requestedScopes: [apple.AppleAuthenticationScope.FULL_NAME, apple.AppleAuthenticationScope.EMAIL],
    })
    if (!identity.identityToken) throw new Error('Apple could not verify your account. Try again.')
    const email = identity.email || emailFromAppleToken(identity.identityToken)
    if (!email) throw new Error('Apple didn’t share your email. Try signing in with email.')
    const name = [identity.fullName?.givenName, identity.fullName?.familyName].filter(Boolean).join(' ')
    return { token: identity.identityToken, email, name }
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && error.code === 'ERR_REQUEST_CANCELED') return null
    throw error
  }
}

export async function googleIdentity() {
  if (!googleConfigured) throw new Error('Google sign-in is unavailable in this build.')
  const { GoogleSignin, isSuccessResponse } = await import('@react-native-google-signin/google-signin')
  GoogleSignin.configure({ webClientId: googleWebClient, iosClientId: googleIosClient })
  if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true })
  const result = await GoogleSignin.signIn()
  if (!isSuccessResponse(result)) return null
  if (!result.data.idToken) throw new Error('Google could not verify your account. Try again.')
  return { token: result.data.idToken, email: result.data.user.email, name: result.data.user.name ?? '' }
}
