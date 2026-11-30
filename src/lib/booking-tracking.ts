import { useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { AppState } from 'react-native'
import type { AppLanguage } from './app-language'
import { HelpyApiError, request } from './helpy-api'

export type TrackingPoint = { latitude: number; longitude: number }
export type TrackingDestination = {
  name: string | null
  address: string | null
  latitude: number | null
  longitude: number | null
}

export type BookingTracking = {
  booking_id: string
  booking_type_id: 1 | 2 | 3
  booking_status: number
  active: boolean
  scheduled_at: string | null
  destination: TrackingDestination | null
  departed_at: string | null
  arrived_at: string | null
  started_at: string | null
  completed_at: string | null
  eta_minutes: number | null
  sharing_location: boolean
  position: TrackingPoint | null
  position_at: string | null
  meeting_scheduled: boolean
  meeting_url: string | null
  delivery: {
    id: string
    name: string
    size: number
    sent_at: string
    review_status: 'pending' | 'accepted' | 'changes_requested'
    review_note: string | null
    reviewed_at: string | null
  } | null
}

export type CustomerTrackingUpdate =
  | { action: 'depart'; eta_minutes?: number }
  | { action: 'arrive' }
  | { action: 'accept_delivery'; delivery_id: string }
  | { action: 'request_changes'; delivery_id: string; note: string }

type Snapshot = { key: string; data?: BookingTracking; stale?: boolean; error?: string }

export function locationPin(destination: TrackingDestination | null): TrackingPoint | undefined {
  if (typeof destination?.latitude === 'number' && typeof destination.longitude === 'number') {
    return { latitude: destination.latitude, longitude: destination.longitude }
  }
}

export function directionsLink(destination: TrackingDestination) {
  const pin = locationPin(destination)
  const query = pin ? `${pin.latitude},${pin.longitude}` : destination.address
  return query ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}` : undefined
}

export function trackingDeliveryLink(id: string) {
  return request<{ url: string }>(`booking-tracking/${id}/delivery-link`)
}

async function requestTracking(id: string, language: AppLanguage, signal: AbortSignal, json?: CustomerTrackingUpdate) {
  const data = await request<BookingTracking>(`booking-tracking/${id}`, { language, signal, json })
  if (data?.booking_id !== id || ![1, 2, 3].includes(data.booking_type_id)) {
    throw new Error('Unexpected booking tracking response')
  }
  return data
}

export function useBookingTracking(id: string | undefined, language: AppLanguage, poll: boolean) {
  const key = id && /^\d+$/.test(id) ? `${id}/${language}` : undefined
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [saving, setSaving] = useState<string>()
  const session = useRef<{ key: string; abort: AbortController; mutation: number; saving: boolean } | undefined>(undefined)

  useFocusEffect(useCallback(() => {
    if (!key || !id) return
    const bookingId = id
    const current = { key, abort: new AbortController(), mutation: 0, saving: false }
    session.current = current
    let fetching = false
    let missing = false

    async function refresh() {
      if (fetching || missing || current.saving || AppState.currentState === 'background') return
      fetching = true
      const version = current.mutation
      const signal = new AbortController()
      const abort = () => signal.abort()
      current.abort.signal.addEventListener('abort', abort)
      const timeout = setTimeout(abort, 12000)
      try {
        const data = await requestTracking(bookingId, language, signal.signal)
        if (session.current === current && current.mutation === version) {
          setSnapshot(previous => ({ key: current.key, data, error: previous?.key === key ? previous?.error : undefined }))
        }
      } catch (failure) {
        if (session.current !== current || current.mutation !== version) return
        missing = failure instanceof HelpyApiError && [404, 405].includes(failure.status)
        setSnapshot(previous => {
          if (missing) return { key: current.key }
          if (previous?.key !== key || !previous?.data) return previous
          return { ...previous, stale: true }
        })
      } finally {
        clearTimeout(timeout)
        current.abort.signal.removeEventListener('abort', abort)
        fetching = false
      }
    }

    void refresh()
    const timer = poll ? setInterval(() => {
      if (AppState.currentState === 'active') void refresh()
    }, 5000) : undefined
    const app = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh()
      else {
        setSnapshot(previous => previous?.key === key && previous?.data ? { ...previous, stale: true } : previous)
      }
    })
    return () => {
      session.current = undefined
      current.abort.abort()
      clearInterval(timer)
      app.remove()
    }
  }, [id, key, language, poll]))

  const update = useCallback(async (json: CustomerTrackingUpdate) => {
    const current = session.current
    if (!id || !key || current?.key !== key || current.saving) return false
    current.saving = true
    current.mutation++
    setSaving(key)
    const signal = new AbortController()
    const timeout = setTimeout(() => signal.abort(), 16000)
    try {
      const data = await requestTracking(id, language, signal.signal, json)
      if (session.current === current) setSnapshot({ key, data })
      return true
    } catch (failure) {
      const error = failure instanceof HelpyApiError && failure.status === 409
        ? 'This booking changed. Check its latest status and try again.'
        : 'Couldn’t update tracking. Try again.'
      if (session.current === current) setSnapshot(previous => ({ ...previous, key, error }))
      return false
    } finally {
      clearTimeout(timeout)
      current.saving = false
      setSaving(previous => previous === key ? undefined : previous)
    }
  }, [id, key, language])

  const current = snapshot?.key === key ? snapshot : undefined
  return { tracking: current?.data, stale: current?.stale, error: current?.error, saving: Boolean(key && saving === key), update }
}
