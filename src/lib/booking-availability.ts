import { isAvailable, type CheckoutScheduleLine, type Slot } from './booking'
import { localBookingPayments, sandboxServerBookings } from './booking-config'
import { getCartAvailability, getVendorAvailability, HelpyApiError, type CheckoutQuote } from './helpy-api'

type Interval = { start: number; end: number }
const oneDay = 24 * 60

function wallClockMinutes(value: string) {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return NaN
  return Number(match[1]) * 60 + Number(match[2])
}

function intervalFor(slot: Slot): Interval | undefined {
  const midnight = Date.parse(`${slot.date}T00:00:00Z`) / 60000
  const [startText = '', endText = ''] = slot.slot.split('-')
  const start = wallClockMinutes(startText)
  const end = wallClockMinutes(endText)
  if (![midnight, start, end].every(Number.isFinite) || start === end) return
  return { start: midnight + start, end: midnight + end + (end < start ? oneDay : 0) }
}

function continuousWindows(intervals: Interval[]) {
  const windows: Interval[] = []
  for (const interval of [...intervals].sort((a, b) => a.start - b.start)) {
    const last = windows[windows.length - 1]
    if (last && last.end >= interval.start) last.end = Math.max(last.end, interval.end)
    else windows.push({ ...interval })
  }
  return windows
}

function formatClock(minutes: number) {
  const clock = minutes % oneDay
  return `${String(Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}`
}

export function combineAvailableSlots(schedules: Slot[][], lines: CheckoutScheduleLine[]): Slot[] {
  if (lines.length === 1 && lines[0].quantity === 1) return schedules[0] ?? []

  const intervals = schedules.map(slots => slots.flatMap(slot => intervalFor(slot) ?? []))
  if (intervals.length === 0 || intervals.some(windows => !windows.length)) return []

  // A simulated multi-service booking uses one continuous window for the whole visit.
  // When the service has no duration, use the length of its published time slot.
  const totalMinutes = lines.reduce((total, line, index) => total + line.quantity *
    (line.minutes ?? Math.min(...intervals[index].map(window => window.end - window.start))), 0)
  const availability = intervals.map(continuousWindows)

  return schedules[0].flatMap(slot => {
    const interval = intervalFor(slot)
    if (!interval) return []
    const end = interval.start + totalMinutes
    if (!availability.every(windows => windows.some(window => window.start <= interval.start && window.end >= end))) return []
    return [{ ...slot, slot: `${formatClock(interval.start)} - ${formatClock(end)}` }]
  })
}

export async function getCheckoutAvailability(
  vendorId: number,
  date: string,
  lines: CheckoutScheduleLine[],
  branchId?: number,
  promoCodeId?: number,
): Promise<{ slots: Slot[]; quote?: CheckoutQuote }> {
  if (!vendorId || !lines.length) return { slots: [] }
  try {
    const quote = await getCartAvailability(cartItems(lines), date, branchId, promoCodeId)
    return {
      quote,
      slots: quote.slots.map(row => ({
        slot: row.slot, date: row.date, isAvailable: true,
        bookingStart: row.booking_date_time, bookingEnd: row.booking_end_datetime,
      })),
    }
  } catch (cause) {
    if (!(cause instanceof HelpyApiError) || cause.status !== 404 || sandboxServerBookings) throw cause
    if (!localBookingPayments && branchId) {
      throw new Error('Availability for this branch is unavailable. Try again later.')
    }
    if ((!localBookingPayments) && (lines.length > 1 || lines[0].quantity > 1)) {
      throw new Error('Availability for multiple services is unavailable. Try again later.')
    }
  }
  const schedules = await Promise.all(lines.map(async line => {
    const slots = await getVendorAvailability(vendorId, line.serviceVendorMapId, date, branchId)
    return slots.filter(slot => isAvailable(slot, branchId))
  }))
  return { slots: combineAvailableSlots(schedules, lines) }
}

export const cartItems = (lines: CheckoutScheduleLine[]) => lines.map(line => ({
  service_vendor_mapp_id: line.serviceVendorMapId, quantity: line.quantity,
}))
