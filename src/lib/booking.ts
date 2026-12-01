import { useSyncExternalStore } from 'react'
import { currentAppLanguage, type AppLanguage } from './app-language'
import type { DealQuote, HelpyBooking, HomeService } from './helpy-api'

export type CheckoutDeal = DealQuote & { variesByBranch: boolean }
export type CheckoutLine = { service: HomeService; quantity: number; deal?: CheckoutDeal }
export type CheckoutScheduleLine = { serviceVendorMapId: number; quantity: number; minutes?: number }
export type Slot = {
  slot: string
  date: string
  isAvailable: number | boolean
  isBooked?: number
  bookingStart?: string
  bookingEnd?: string
}
export type LocalBookingStatus = 'confirmed' | 'requested' | 'completed' | 'cancelled' | 'declined' | 'expired'

export type LocalBooking = {
  id: string
  lines: CheckoutLine[]
  schedule: CheckoutScheduleLine[]
  branchId?: number
  date: string
  slot: string
  location: string
  address: string
  total: number
  status: LocalBookingStatus
  respondBy?: number
  review?: { rating: number; text: string }
  supportMessage?: string
}

type BookingFeed = { items?: HelpyBooking[]; loading: boolean; error: string; revision: number }
const initialFeed: BookingFeed = { loading: true, error: '', revision: 0 }
let bookingFeed = initialFeed
let bookingSession = 0
let feedRequest: { language: AppLanguage; promise: Promise<void> } | undefined
const EMPTY_LINES: CheckoutLine[] = []
const EMPTY_BOOKINGS: LocalBooking[] = []
const drafts = new Map<number, CheckoutLine[]>()
let bookings: LocalBooking[] = []
let nextBookingId = 0
let expiryTimer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
const bookingUpdateListeners = new Set<(id: string) => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function notify() {
  listeners.forEach(listener => listener())
}

export function useCheckoutLines(vendorId: number) {
  return useSyncExternalStore(subscribe, () => drafts.get(vendorId) ?? EMPTY_LINES, () => EMPTY_LINES)
}

export function changeQuantity(service: HomeService, change: number, deal?: CheckoutDeal | null) {
  const lines = drafts.get(service.vendorId) ?? EMPTY_LINES
  const existing = lines.find(line => line.service.serviceVendorMapId === service.serviceVendorMapId)
  const quantity = Math.max(0, Math.min(10, (existing?.quantity ?? 0) + change))
  if (!existing && !quantity) return
  const next = { service, quantity, deal: deal === undefined ? existing?.deal : deal ?? undefined }
  // Reinsert the draft so Home follows the last business the customer selected.
  drafts.delete(service.vendorId)
  if (existing) {
    drafts.set(service.vendorId, lines.flatMap(line => line === existing
      ? quantity ? [next] : []
      : [line]))
  } else if (quantity) {
    drafts.set(service.vendorId, [...lines, next])
  }
  notify()
}

export function clearCheckoutDeals(vendorId: number) {
  const lines = drafts.get(vendorId)
  if (lines?.some(line => line.deal)) {
    drafts.set(vendorId, lines.map(({ service, quantity }) => ({ service, quantity })))
    notify()
  }
}

export function clearCheckout(vendorId: number) {
  drafts.delete(vendorId)
  notify()
}

export function restoreCheckout(vendorId: number, services: HomeService[], requested: string) {
  if (drafts.get(vendorId)?.length) return 'cart-exists'
  let entries: unknown
  try {
    entries = JSON.parse(requested)
  } catch {
    return 'unavailable'
  }
  if (!Array.isArray(entries) || !entries.length) return 'unavailable'

  const current = new Map(services.map(service => [service.serviceVendorMapId, service]))
  const lines: CheckoutLine[] = []
  for (const entry of entries) {
    if (!Array.isArray(entry) || entry.length !== 2) return 'unavailable'
    const [id, quantity] = entry
    const service = current.get(id)
    if (!service || service.vendorId !== vendorId || service.price <= 0
      || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) return 'unavailable'
    lines.push({ service, quantity })
    current.delete(id)
  }
  drafts.set(vendorId, lines)
  notify()
  return 'restored'
}

export function resetBookingSession() {
  drafts.clear()
  bookings = []
  clearTimeout(expiryTimer)
  bookingFeed = { items: [], loading: false, error: '', revision: bookingFeed.revision + 1 }
  bookingSession += 1
  feedRequest = undefined
  notify()
}

export function useBookingSession() {
  return useSyncExternalStore(subscribe, () => bookingSession, () => 0)
}

export function useBookingFeed() {
  return useSyncExternalStore(subscribe, () => bookingFeed, () => initialFeed)
}

export function notifyBookingUpdate(id: string) {
  bookingUpdateListeners.forEach(listener => listener(id))
}

export function subscribeBookingUpdates(id: string, refresh: () => void) {
  const listener = (updatedId: string) => { if (updatedId === id) refresh() }
  bookingUpdateListeners.add(listener)
  return () => { bookingUpdateListeners.delete(listener) }
}

export function refreshBookingFeed(load: () => Promise<HelpyBooking[]>, language = currentAppLanguage()) {
  if (feedRequest?.language === language) return feedRequest.promise
  const revision = bookingFeed.revision
  const isCurrent = () => revision === bookingFeed.revision && promise === feedRequest?.promise
  bookingFeed = { ...bookingFeed, loading: true, error: '' }
  const promise = Promise.resolve().then(load).then(items => {
    if (isCurrent()) bookingFeed = { items, loading: false, error: '', revision }
  }).catch(() => {
    if (isCurrent()) {
      bookingFeed = { ...bookingFeed, loading: false, error: 'Check your connection and try again.' }
    }
  }).finally(() => {
    if (isCurrent()) {
      feedRequest = undefined
      notify()
    }
  })
  feedRequest = { language, promise }
  notify()
  return promise
}

export function updateBookingFeedItem(item: HelpyBooking, { afterWrite = false } = {}) {
  if (!bookingFeed.items?.some(booking => booking.id === item.id)) return
  const staleRefresh = afterWrite && Boolean(feedRequest)
  if (staleRefresh) feedRequest = undefined
  bookingFeed = {
    ...bookingFeed,
    ...(staleRefresh ? { loading: false, revision: bookingFeed.revision + 1 } : {}),
    items: bookingFeed.items.map(booking => booking.id === item.id
      ? { ...item, reviewed: item.reviewed || booking.reviewed }
      : booking),
  }
  notify()
}

export function useLocalBookings() {
  return useSyncExternalStore(subscribe, () => bookings, () => EMPTY_BOOKINGS)
}

export function saveLocalBooking(input: Omit<LocalBooking, 'id' | 'respondBy'>) {
  const respondBy = input.status === 'requested' ? Date.now() + 30 * 60 * 1000 : undefined
  const booking = { ...input, respondBy, id: `local-booking-${++nextBookingId}` }
  bookings = [booking, ...bookings]
  scheduleLocalExpiry()
  notify()
  return booking.id
}

export function updateLocalBooking(id: string, change: Partial<Pick<LocalBooking, 'status' | 'date' | 'slot' | 'review' | 'supportMessage'>>) {
  bookings = bookings.map(booking => booking.id === id ? { ...booking, ...change } : booking)
  if (change.status) scheduleLocalExpiry()
  notify()
}

function scheduleLocalExpiry() {
  clearTimeout(expiryTimer)
  const deadline = Math.min(...bookings.flatMap(booking => booking.status === 'requested' && booking.respondBy ? [booking.respondBy] : []))
  if (!Number.isFinite(deadline)) return
  expiryTimer = setTimeout(() => {
    bookings = bookings.map(booking => booking.status === 'requested' && localBookingStatus(booking) === 'expired'
      ? { ...booking, status: 'expired' } : booking)
    scheduleLocalExpiry()
    notify()
  }, Math.max(0, deadline - Date.now()))
}

export function money(price: number, language = currentAppLanguage()) {
  if (language === 'en') return `QAR ${Number.isInteger(price) ? price : price.toFixed(2)}`
  return new Intl.NumberFormat('ar-QA', {
    style: 'currency', currency: 'QAR', minimumFractionDigits: Number.isInteger(price) ? 0 : 2,
  }).format(price)
}

export function bookingNumber(value: number, language = currentAppLanguage()) {
  return language === 'ar' ? new Intl.NumberFormat('ar-QA').format(value) : String(value)
}

// Dates are appointment days in Qatar irrespective of the customer's device time zone.
const qatarDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' })
export function today() {
  const parts = qatarDate.formatToParts(new Date())
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-')
}

export function dayAfter(day: string, days = 1) {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function dateLabel(day: string, options: Intl.DateTimeFormatOptions, language = currentAppLanguage()) {
  const date = new Date(`${day.slice(0, 10)}T12:00:00Z`)
  return Number.isNaN(date.getTime()) ? day : new Intl.DateTimeFormat(language === 'ar' ? 'ar-QA' : 'en-GB', {
    ...options, calendar: 'gregory', timeZone: 'UTC',
  }).format(date)
}

export function timeLabel(value: string, language = currentAppLanguage()) {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(AM|PM))?$/i)
  if (!match) return value.trim()
  const meridiem = match[3]?.toUpperCase()
  const hour = meridiem ? Number(match[1]) % 12 + (meridiem === 'PM' ? 12 : 0) : Number(match[1])
  if (language === 'ar') {
    return new Intl.DateTimeFormat('ar-QA', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' })
      .format(Date.UTC(2000, 0, 1, hour, Number(match[2])))
  }
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? 'AM' : 'PM'}`
}

export function timeRange(slot: string, language = currentAppLanguage()) {
  const [start, end] = slot.split(/\s*[–-]\s*/)
  return end ? `${timeLabel(start, language)}–${timeLabel(end, language)}` : timeLabel(start, language)
}

export function isAvailable(slot: Slot, branchId?: number) {
  // Public customer API marks selectable slots as 1 and includes isBooked.
  // Branch schedules and older vendor schedules encode occupied slots as 1.
  return Number(slot.isAvailable) === (branchId || slot.isBooked === undefined ? 0 : 1)
}

export function serviceMinutes(service: HomeService) {
  const raw = service.raw
  const duration = Number(raw.duration_minutes)
  if (Number.isFinite(duration) && duration > 0) return duration
  const unit = String(raw.duration_unit_text ?? '').toLowerCase()
  const value = Number(raw.duration)
  if (!Number.isFinite(value) || value <= 0) return undefined
  if (['hour', 'hours'].includes(unit)) return Math.round(value * 60)
  if (['min', 'minute', 'minutes'].includes(unit)) return Math.round(value)
}

export function useActiveCheckoutVendor() {
  return useSyncExternalStore(subscribe, () => {
    let active = 0
    for (const [vendorId, lines] of drafts) {
      if (lines.length) active = vendorId
    }
    return active
  }, () => 0)
}

export function localBookingStatus(booking: LocalBooking): LocalBookingStatus {
  return booking.status === 'requested' && booking.respondBy && booking.respondBy <= Date.now()
    ? 'expired'
    : booking.status
}

export const bookingLabels: Record<LocalBookingStatus, string> = {
  confirmed: 'Booking confirmed',
  requested: 'Awaiting response',
  completed: 'Booking completed',
  cancelled: 'Booking cancelled',
  declined: 'Request declined',
  expired: 'Request expired',
}
