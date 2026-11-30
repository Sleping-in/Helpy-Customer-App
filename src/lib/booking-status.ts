import { appText, currentAppLanguage } from './app-language'
import { dateLabel, localBookingStatus, timeLabel, timeRange, today, type LocalBooking } from './booking'
import type { HelpyBooking } from './helpy-api'

export type BookingStatus = 'confirmed' | 'requested' | 'completed' | 'cancelled' | 'declined' | 'expired' | 'in-progress' | 'awaiting-payment' | 'payment-failed' | 'other'

export function bookingStatus(booking: HelpyBooking): BookingStatus {
  const code = String(booking.raw.booking_status ?? '')
  const label = booking.status.trim().toLowerCase()
  const acceptance = String(booking.raw.vendor_acceptance ?? booking.raw.localStatus ?? '').toLowerCase()

  if (code === '2' || label === 'completed' || label === 'booking completed') return 'completed'
  if (acceptance === 'expired' || label.includes('expired')) return 'expired'
  if (acceptance === 'declined') return 'declined'
  if (code === '3' || /^(booking )?cancel+ed$/.test(label)) return 'cancelled'
  if (code === '4' && ['failed', 'فشل'].includes(String(booking.raw.payment_status).toLowerCase())) return 'payment-failed'
  if (code === '4' || /declined|rejected/.test(label)) return 'declined'
  if (code === '5' || label === 'awaiting payment') return 'awaiting-payment'
  if (code === '1' || label === 'in progress') return 'in-progress'
  if (acceptance === 'requested' || /awaiting response|booking requested/.test(label)) return 'requested'
  if (code === '0' || ['accepted', 'confirmed'].includes(acceptance) || /^(booking )?confirmed$|^upcoming$/.test(label)) return 'confirmed'
  return 'other'
}

export function bookingDay(booking: HelpyBooking) {
  return booking.date.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? ''
}

export function bookingDateLabel(booking: HelpyBooking, relative = false) {
  const day = bookingDay(booking)
  if (!day) return booking.date
  if (relative && day === today()) return appText(currentAppLanguage(), 'Today')
  return dateLabel(day, { weekday: 'short', day: 'numeric', month: 'short' })
}

export function bookingTimeLabel(booking: HelpyBooking, language = currentAppLanguage()) {
  const start = (booking.appointmentStart ?? booking.time).match(/^\d{4}-\d{2}-\d{2}[ T](\d{2}:\d{2})/)?.[1]
  if (!start) return booking.time && booking.time !== booking.date ? timeRange(booking.time, language) : ''
  const end = booking.appointmentEnd?.match(/[ T](\d{2}:\d{2})/)?.[1]
  return end ? timeRange(`${start} - ${end}`, language) : timeLabel(start, language)
}

export function bookingStartTimeLabel(booking: HelpyBooking) {
  return bookingTimeLabel(booking).split('–')[0]
}

export function bookingBannerSchedule(booking: HelpyBooking) {
  const date = bookingDateLabel(booking, true)
  const time = bookingStartTimeLabel(booking)
  if (bookingStatus(booking) === 'requested') {
    const language = currentAppLanguage()
    const requested = [bookingDay(booking) === today() && time ? '' : date, time].filter(Boolean).join(language === 'ar' ? '، ' : ', ')
    return requested ? appText(language, 'Requested · {time}', { time: requested }) : ''
  }
  return [date, time].filter(Boolean).join(' · ')
}

export function bookingStartsAt(booking: HelpyBooking) {
  const day = bookingDay(booking)
  const time = bookingTimeLabel(booking, 'en').match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?/i)
  if (!day || !time) return undefined
  const [ , hour, minute, period ] = time
  const hours = period ? Number(hour) % 12 + (period.toUpperCase() === 'PM' ? 12 : 0) : Number(hour)
  const timestamp = Date.parse(`${day}T${String(hours).padStart(2, '0')}:${minute}:00+03:00`)
  return Number.isFinite(timestamp) ? timestamp : undefined
}

export function isPastBooking(booking: HelpyBooking) {
  const status = bookingStatus(booking)
  const day = bookingDay(booking)
  return ['completed', 'cancelled', 'declined', 'expired', 'payment-failed'].includes(status) || Boolean(day && day < today())
}

export function nextActiveBooking(bookings: HelpyBooking[], now = Date.now()) {
  return bookings.filter(booking => {
    if (!booking.id || isPastBooking(booking)) return false
    const status = bookingStatus(booking)
    const startsAt = bookingStartsAt(booking)
    return status === 'requested' || status === 'confirmed' && (startsAt === undefined || startsAt >= now)
  }).sort((a, b) =>
    Number(bookingStatus(b) === 'requested') - Number(bookingStatus(a) === 'requested')
    || (bookingStartsAt(a) ?? Infinity) - (bookingStartsAt(b) ?? Infinity)
  )[0]
}

export function bookingRepeatTarget(booking?: HelpyBooking, fromHome = false) {
  const service = booking?.services.length === 1 ? booking.services[0] : undefined
  if (service && service.serviceVendorMapId > 0 && (service.quantity ?? 1) === 1) {
    return { pathname: '/service-detail' as const, params: {
      serviceVendorMapId: String(service.serviceVendorMapId), name: service.name,
      ...(fromHome ? { returnTo: 'home' } : {}),
    } }
  }
  if (booking && booking.providerId > 0) {
    return { pathname: '/business-detail' as const, params: {
      vendorId: String(booking.providerId),
      ...(booking.services.length ? { repeatServices: JSON.stringify(booking.services.map(item => [
        item.serviceVendorMapId, item.quantity ?? 1,
      ])) } : {}),
    } }
  }
}

export function latestRepeatBooking(bookings: HelpyBooking[]) {
  return bookings.filter(booking => bookingStatus(booking) === 'completed' && bookingRepeatTarget(booking))
    .sort((a, b) => (bookingStartsAt(b) ?? 0) - (bookingStartsAt(a) ?? 0))[0]
}

export function localBookingRecord(booking: LocalBooking): HelpyBooking {
  const first = booking.lines[0]?.service
  const status = localBookingStatus(booking)
  const language = currentAppLanguage()
  return {
    id: booking.id,
    reference: `#${booking.id}`,
    service: first?.name ?? appText(language, 'Booked service'),
    provider: first?.provider ?? appText(language, 'Service provider'),
    providerId: first?.vendorId ?? 0,
    services: booking.lines.map(({ service, quantity }) => ({
      name: service.name, image: service.image, serviceVendorMapId: service.serviceVendorMapId,
      quantity, price: service.price * quantity,
    })),
    date: booking.date,
    time: booking.slot,
    status,
    price: booking.total,
    image: first?.image ?? '',
    address: booking.address,
    reviewed: Boolean(booking.review),
    raw: { localStatus: status, location: booking.location, respondBy: booking.respondBy },
  }
}
