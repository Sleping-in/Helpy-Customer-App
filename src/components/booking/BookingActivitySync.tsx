import { requireOptionalNativeModule } from 'expo'
import { useEffect, useRef, useState } from 'react'
import { AppState, Platform } from 'react-native'
import { useAppLanguage, type AppLanguage } from '../../lib/app-language'
import { refreshBookingFeed } from '../../lib/booking'
import { bookingBannerSchedule, bookingStartsAt, bookingStartTimeLabel, bookingStatus, nextActiveBooking } from '../../lib/booking-status'
import { getBookings } from '../../lib/helpy-api'
import { hasUserSession } from '../../lib/session'
import { useBookingRecords } from '../../lib/use-booking-records'

export type BookingActivityUpdate = {
  bookingId: string
  awaiting: boolean
  schedule: string
  shortTime: string
  language: AppLanguage
  deadline?: number
}

const supported = Platform.OS === 'ios' && parseFloat(String(Platform.Version)) >= 16.2
  && Boolean(requireOptionalNativeModule('ExpoWidgets'))
const confirmedLeadTime = 2 * 60 * 60_000

export async function clearCustomerBookingActivity() {
  if (!supported) return
  const { reconcileBookingActivity } = await import('./BookingActivity.ios')
  await reconcileBookingActivity(undefined, () => true)
}

function SyncBookingActivity() {
  const { language, t } = useAppLanguage()
  const { bookings, items, loading, error } = useBookingRecords()
  const [foreground, setForeground] = useState(AppState.currentState === 'active')
  const [clock, setClock] = useState(Date.now)
  const pending = useRef(Promise.resolve())
  const next = nextActiveBooking(bookings, clock)
  const awaiting = !!next && bookingStatus(next) === 'requested'
  const start = next && bookingStartsAt(next)
  const startTime = next && bookingStartTimeLabel(next)
  const schedule = next && bookingBannerSchedule(next)
  const localDeadline = Number(next?.raw.respondBy) || undefined
  const responseBy = String(next?.raw.vendor_accept_by ?? '').replace(' ', 'T')
  const responseDeadline = Date.parse(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(responseBy) ? `${responseBy}Z` : responseBy)
  const deadline = awaiting ? localDeadline ?? (responseDeadline || undefined) : start
  const activeBookingId = next && (awaiting || (start !== undefined && start <= clock + confirmedLeadTime)) ? next.id : undefined
  const confirmedWindowStart = !awaiting && start !== undefined && start - confirmedLeadTime > clock ? start - confirmedLeadTime : undefined

  useEffect(() => {
    let activeEffect = true
    function refresh() {
      void hasUserSession().then(user => {
        if (user && activeEffect && AppState.currentState === 'active') return refreshBookingFeed(() => getBookings(language), language)
        if (!user && activeEffect && AppState.currentState === 'active') return clearCustomerBookingActivity()
      }).catch(() => undefined)
    }
    if (AppState.currentState === 'active') refresh()
    const subscription = AppState.addEventListener('change', state => {
      const active = state === 'active'
      if (active) {
        setClock(Date.now())
        refresh()
      }
      setForeground(active)
    })
    return () => { activeEffect = false; subscription.remove() }
  }, [language])

  useEffect(() => {
    if (!foreground) return
    const recheckAt = confirmedWindowStart ?? (!awaiting ? start : undefined)
    if (recheckAt === undefined || recheckAt <= clock) return
    const delay = Math.min(recheckAt - Date.now() + 1000, 24 * 60 * 60_000)
    const timer = setTimeout(() => setClock(Date.now()), Math.max(delay, 0))
    return () => clearTimeout(timer)
  }, [awaiting, clock, confirmedWindowStart, foreground, start])

  useEffect(() => {
    if (!foreground || loading || error || items === undefined) return
    let current = true
    pending.current = pending.current.then(async () => {
      if (!current || AppState.currentState !== 'active') return
      const { reconcileBookingActivity } = await import('./BookingActivity.ios')
      const update = activeBookingId ? {
        bookingId: activeBookingId, awaiting, schedule: schedule || t('Open Helpy for details'),
        shortTime: startTime || 'Helpy', deadline, language,
      } : undefined
      await reconcileBookingActivity(update, () => current && AppState.currentState === 'active')
    }).catch(() => {
      // Live Activities can be disabled in system settings and are optional for booking.
    })
    return () => { current = false }
  }, [activeBookingId, awaiting, deadline, error, foreground, items, language, loading, schedule, startTime, t])

  return null
}

export function BookingActivitySync() {
  return supported ? <SyncBookingActivity /> : null
}
