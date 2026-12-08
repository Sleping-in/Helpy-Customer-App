import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { Platform } from 'react-native'
import { useReducedMotion } from '../components/auth/useReducedMotion'
import { BookingActivitySync } from '../components/booking/BookingActivitySync'
import { FirebaseBookingNotifications, FirebaseScreenTracking } from '../components/FirebaseRuntime'
import { useAppLanguage } from '../lib/app-language'
import { BookingChatProvider } from '../lib/booking-chat'
import { DiscoveryCategoryProvider } from '../lib/discovery-category'
import { colors } from '../lib/theme'

export default function RootLayout() {
  const reduceMotion = useReducedMotion()
  const { rtl } = useAppLanguage()
  const animation = Platform.OS === 'android'
    ? (rtl ? 'ios_from_left' : 'ios_from_right')
    : (rtl ? 'slide_from_left' : 'slide_from_right')
  return (
    <DiscoveryCategoryProvider>
      <BookingChatProvider>
        <StatusBar style="dark" />
        <BookingActivitySync />
        <FirebaseBookingNotifications />
        <FirebaseScreenTracking />
        <Stack screenOptions={{ headerShown: false, animation: reduceMotion ? 'none' : animation, gestureEnabled: true }}>
          <Stack.Screen name="index" options={{ animation: 'none', contentStyle: { backgroundColor: colors.white } }} />
          <Stack.Screen name="splash" options={{ animation: 'none', contentStyle: { backgroundColor: colors.white } }} />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="service-detail" options={{ presentation: 'transparentModal', animation: 'none', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }} />
          <Stack.Screen name="booking-detail"
            dangerouslySingular={(_, params) => typeof params.id === 'string' ? params.id : undefined}
            options={{ animationTypeForReplace: 'push' }} />
          <Stack.Screen name="business-detail" options={{ animationTypeForReplace: 'push' }} />
        </Stack>
      </BookingChatProvider>
    </DiscoveryCategoryProvider>
  )
}
