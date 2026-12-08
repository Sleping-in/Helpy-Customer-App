import type { RemoteMessage } from '@react-native-firebase/messaging'
import { router, useGlobalSearchParams, usePathname } from 'expo-router'
import { useEffect, useRef } from 'react'
import { Alert, AppState } from 'react-native'
import { appText, getAppLanguage } from '../lib/app-language'
import { notifyBookingUpdate, refreshBookingFeed, useBookingSession } from '../lib/booking'
import { bookingChatNotification } from '../lib/chat'
import { useBookingChats } from '../lib/booking-chat'
import { hasNativeFirebase, loadPushClient, syncPushRegistration } from '../lib/firebase-push'
import { getBookings, getProfile, markNotificationRead } from '../lib/helpy-api'
import { hasUserSession, readAccessToken, readSessionUserId } from '../lib/session'

const screens: Record<string, string> = {
  '/': 'Home',
  '/services': 'Services',
  '/bookings': 'Bookings',
  '/profile': 'Profile',
  '/business-detail': 'Provider',
  '/service-detail': 'Service',
  '/booking-detail': 'Booking',
  '/booking-review': 'Checkout',
  '/notifications': 'Notifications',
}

export function FirebaseScreenTracking() {
  const pathname = usePathname()
  useEffect(() => {
    const name = screens[pathname]
    if (!name || !hasNativeFirebase()) return
    void import('@react-native-firebase/analytics').then(sdk =>
      sdk.logScreenView(sdk.getAnalytics(), { screen_name: name, screen_class: name })).catch(() => undefined)
    void import('@react-native-firebase/crashlytics').then(sdk =>
      sdk.log(sdk.getCrashlytics(), `Screen: ${name}`)).catch(() => undefined)
  }, [pathname])
  return null
}

export function FirebaseBookingNotifications() {
  const { refresh: refreshChats } = useBookingChats()
  const sessionRevision = useBookingSession()
  const pathname = usePathname()
  const { bookingId, id: detailId } = useGlobalSearchParams<{ bookingId?: string; id?: string }>()
  const openChat = useRef<string | undefined>(undefined)
  const openBooking = useRef<string | undefined>(undefined)
  const permissionRequested = useRef(false)
  useEffect(() => {
    openChat.current = pathname === '/messages' ? bookingId : undefined
    openBooking.current = pathname === '/booking-detail' ? detailId : undefined
  }, [pathname, bookingId, detailId])
  useEffect(() => {
    let active = true
    let lastOpened: string | undefined
    let stopListening: (() => void) | undefined

    async function belongsToSession(message: RemoteMessage) {
      const token = await readAccessToken()
      if (!token || !active || !await hasUserSession()) return false
      const recipient = String(message.data?.user_id ?? '')
      if (/^[1-9]\d*$/.test(recipient)) {
        const stored = await readSessionUserId()
        const owner = stored ?? (await getProfile(token).catch(() => undefined))?.id
        if (String(owner) !== recipient) return false
      }
      return active && token === await readAccessToken()
    }

    async function open(message: RemoteMessage) {
      if (!await belongsToSession(message)) return
      if (message.messageId && message.messageId === lastOpened) return
      lastOpened = message.messageId
      const itemId = String(message.data?.notification_history_id ?? '')
      if (/^[1-9]\d*$/.test(itemId)) void markNotificationRead(itemId).catch(() => undefined)
      const id = String(message.data?.booking_id ?? '')
      if (/^[1-9]\d*$/.test(id) && message.data?.notification_type === bookingChatNotification) {
        if (openChat.current !== id) router.push({ pathname: '/messages', params: { bookingId: id } })
      } else if (/^[1-9]\d*$/.test(id)) {
        if (openBooking.current === id) notifyBookingUpdate(id)
        else router.navigate({ pathname: '/booking-detail', params: { id } })
      }
      else router.push('/notifications')
    }

    async function refresh() {
      if (!active) return
      if (!await hasUserSession()) {
        permissionRequested.current = false
        return
      }
      refreshChats()
      const prompt = !permissionRequested.current
      permissionRequested.current = true
      await syncPushRegistration(prompt)
    }

    void loadPushClient().then(client => {
      if (!client || !active) return
      const { sdk, messaging } = client
      const onOpen = sdk.onNotificationOpenedApp(messaging, message => { void open(message).catch(() => undefined) })
      const onToken = sdk.onTokenRefresh(messaging, () => { void syncPushRegistration().catch(() => undefined) })
      const onReceive = sdk.onMessage(messaging, async message => {
        if (!await belongsToSession(message)) return
        const id = String(message.data?.booking_id ?? '')
        if (message.data?.notification_type === bookingChatNotification) {
          refreshChats()
          if (openChat.current === id) return
        } else if (/^[1-9]\d*$/.test(id)) {
          notifyBookingUpdate(id)
          if (openBooking.current === id) return
        }
        const language = await getAppLanguage()
        if (/^[1-9]\d*$/.test(id)) {
          void refreshBookingFeed(() => getBookings(language), language)
        }
        if (!message.notification) return
        Alert.alert(message.notification.title || 'Helpy', message.notification.body || '', [
          { text: appText(language, 'Dismiss'), style: 'cancel' },
          { text: appText(language, 'View'), onPress: () => { void open(message).catch(() => undefined) } },
        ])
      })
      stopListening = () => { onOpen(); onToken(); onReceive() }
      void sdk.getInitialNotification(messaging).then(message => message ? open(message) : undefined).catch(() => undefined)
    }).catch(() => undefined)
    void refresh().catch(() => undefined)
    const resume = AppState.addEventListener('change', state => { if (state === 'active') void refresh().catch(() => undefined) })
    return () => { active = false; resume.remove(); stopListening?.() }
  }, [refreshChats, sessionRevision])
  return null
}
