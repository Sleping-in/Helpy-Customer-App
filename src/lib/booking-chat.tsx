import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AppState } from 'react-native'
import { useBookingSession } from './booking'
import { getBookingChatStatuses, type BookingChatStatus } from './chat'
import type { HelpyBooking } from './helpy-api'
import { hasUserSession } from './session'

const BookingChat = createContext<{
  unread: BookingChatStatus[]
  markViewed: (bookingId: string, throughId: string) => void
  refresh: () => void
}>({ unread: [], markViewed: () => {}, refresh: () => {} })

export function hasProviderChat(booking: HelpyBooking) {
  return !booking.raw.localStatus && /^[1-9]\d*$/.test(booking.id)
    && Number.isSafeInteger(booking.providerId) && booking.providerId > 0
    && !['4', '5'].includes(String(booking.raw.booking_status))
}

export function BookingChatProvider({ children }: { children: ReactNode }) {
  const revision = useBookingSession()
  const [status, setStatus] = useState<{ revision: number; rows: BookingChatStatus[] }>()
  const [viewed, setViewed] = useState<{ revision: number; through: Map<string, number> }>()
  const refreshRef = useRef<() => void>(undefined)
  const refresh = useCallback(() => refreshRef.current?.(), [])

  useEffect(() => {
    const controller = new AbortController()
    let loading = false
    let refreshAgain = false
    async function load() {
      if (controller.signal.aborted || AppState.currentState === 'background') return
      if (loading) {
        refreshAgain = true
        return
      }
      loading = true
      try {
        const rows = await hasUserSession() ? await getBookingChatStatuses(controller.signal) : []
        if (!controller.signal.aborted) setStatus({ revision, rows })
      } catch {
        // Keep the last successful unread counts during a temporary outage.
      } finally {
        loading = false
        if (refreshAgain) {
          refreshAgain = false
          void load()
        }
      }
    }

    refreshRef.current = () => void load()
    void load()
    const interval = setInterval(load, 15000)
    const resume = AppState.addEventListener('change', state => { if (state === 'active') void load() })
    return () => {
      refreshRef.current = undefined
      clearInterval(interval)
      resume.remove()
      controller.abort()
    }
  }, [revision])

  const markViewed = useCallback((bookingId: string, throughId: string) => {
    setViewed(previous => {
      const through = new Map(previous?.revision === revision ? previous.through : [])
      through.set(bookingId, Math.max(through.get(bookingId) ?? 0, Number(throughId)))
      return { revision, through }
    })
  }, [revision])

  const unread = status?.revision === revision ? status.rows.filter(row =>
    Number(row.message.id) > (viewed?.revision === revision ? viewed.through.get(row.booking.id) ?? 0 : 0)
  ) : []

  return <BookingChat.Provider value={{ unread, markViewed, refresh }}>{children}</BookingChat.Provider>
}

export function useBookingChats() {
  return useContext(BookingChat)
}
