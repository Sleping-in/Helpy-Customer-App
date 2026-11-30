import { Stack } from 'expo-router'
import { Platform } from 'react-native'
import { authBlue, authTransitionDuration } from '../../components/auth/AuthPanel'
import { AuthStateProvider } from '../../components/auth/AuthState'
import { useReducedMotion } from '../../components/auth/useReducedMotion'
import { useAppLanguage } from '../../lib/app-language'

export default function AuthLayout() {
  const reducedMotion = useReducedMotion()
  const { rtl } = useAppLanguage()
  const animation = Platform.OS === 'android' ? (rtl ? 'ios_from_left' : 'ios_from_right') : 'fade'
  return (
    <AuthStateProvider>
      <Stack screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: authBlue },
        animation: reducedMotion ? 'none' : animation,
        animationDuration: authTransitionDuration,
      }} />
    </AuthStateProvider>
  )
}
