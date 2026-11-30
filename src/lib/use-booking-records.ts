import { useFocusEffect } from 'expo-router'
import { useCallback } from 'react'
import { AppState } from 'react-native'
import { useAppLanguage } from './app-language'
import { refreshBookingFeed, useBookingFeed, useLocalBookings } from './booking'
import { localBookingPayments } from './booking-config'
import { localBookingRecord } from './booking-status'
import { getBookings } from './helpy-api'

export function useBookingRecords() {
  const feed = useBookingFeed()
  const local = useLocalBookings()

  return {
    ...feed,
    bookings: [...(localBookingPayments ? local.map(localBookingRecord) : []), ...(feed.items ?? [])].filter(booking => booking.id),
  }
}

export function useRefreshBookingsOnFocus() {
  const { language } = useAppLanguage()
  useFocusEffect(useCallback(() => {
    const refresh = () => refreshBookingFeed(() => getBookings(language), language)
    void refresh()
    const onResume = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh()
    })
    return () => onResume.remove()
  }, [language]))
}
