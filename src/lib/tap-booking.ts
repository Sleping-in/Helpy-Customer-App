import { Platform } from 'react-native'
import { dayAfter, isAvailable, type CheckoutLine, type Slot } from './booking'
import { getBookings, getProfile, getVendorAvailability, HelpyApiError, request, type HelpyBooking, type HomeAddress, type ServiceBranch } from './helpy-api'
import { hasUserSession, readAccessToken } from './session'

type TapCheckout = { kind: 'hosted'; url: string } | { kind: 'native'; config: Record<string, unknown> } | { kind: 'checking' }

export const supportsTapSdk = Platform.OS === 'ios' || Platform.OS === 'android'
const tapMode = process.env.EXPO_PUBLIC_HELPY_TAP_SANDBOX === '1' ? 'test' : 'live'
const paymentUnavailable = 'Tap payment is unavailable for this booking.'

let nextTapCheckout: { bookingId: string; totalMinor: number } | undefined

// Only an intentional checkout action can auto-open Tap. A booking link has no payment intent.
export function queueTapCheckout(bookingId: string, totalMinor: number) {
  if (supportsTapSdk && totalMinor > 0) nextTapCheckout = { bookingId, totalMinor }
}

export function consumeTapCheckout(bookingId: string) {
  const checkout = nextTapCheckout
  nextTapCheckout = undefined
  return checkout?.bookingId === bookingId ? checkout.totalMinor : undefined
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function amountMinor(amount: unknown) {
  if ((typeof amount !== 'string' && typeof amount !== 'number') || !/^\d+(?:\.\d{1,2})?$/.test(String(amount))) return NaN
  return Math.round(Number(amount) * 100)
}

function bookingTime(value: string | undefined) {
  return value?.match(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?/)?.[0].replace('T', ' ')
}

function slotTimes(slot: Slot) {
  const start = bookingTime(slot.bookingStart)
  const end = bookingTime(slot.bookingEnd)
  if (start?.length === 19 && end?.length === 19 && end > start) return { start, end }

  const times = slot.slot.trim().match(/^(\d{2}:\d{2})(?::\d{2})?\s*-\s*(\d{2}:\d{2})(?::\d{2})?$/)
  if (!times || !/^\d{4}-\d{2}-\d{2}$/.test(slot.date) || times[1] === times[2]) {
    throw new Error('Couldn’t check that time. Try again.')
  }
  const endDate = times[2] < times[1] ? dayAfter(slot.date) : slot.date
  return { start: `${slot.date} ${times[1]}:00`, end: `${endDate} ${times[2]}:00` }
}

export async function getTapBookingTotal(serviceVendorMapId: number, promoCodeId?: number) {
  const quote = await request<{ final_price?: unknown; can_proceed?: unknown }>('booking-preflight', {
    json: { service_vendor_mapp_id: serviceVendorMapId, promo_code_id: promoCodeId, payment_type: 'online' },
  })
  const amount = amountMinor(quote.final_price)
  if (Number(quote.can_proceed) !== 1 || !Number.isSafeInteger(amount) || amount < 0) {
    throw new Error('Couldn’t check the booking price. Try again.')
  }
  return amount
}

export function isPendingTapBooking(booking: HelpyBooking) {
  const payment = record(booking.raw.payment)
  const method = String(payment.payment_method ?? booking.raw.payment_type ?? '').toLowerCase()
  return String(booking.raw.booking_status) === '5' && method === 'tap'
    && ['pending', 'قيد الانتظار'].includes(String(payment.payment_status ?? booking.raw.payment_status).toLowerCase())
}

export async function reconcileTapCharge(bookingId: string, result: string) {
  let chargeId = result.trim()
  if (chargeId.startsWith('{')) {
    const data = record(JSON.parse(chargeId))
    chargeId = String(data.chargeId ?? data.charge_id ?? record(data.charge).id ?? data.id ?? '')
  }
  if (!/^chg_[a-z\d_-]+$/i.test(chargeId)) return
  await request('tap/reconcile-booking', { json: { booking_id: bookingId, charge_id: chargeId } })
}

export async function createTapBooking(input: {
  lines: CheckoutLine[]
  branch?: ServiceBranch
  address?: HomeAddress
  onlineAppointment?: boolean
  slot: Slot
  totalMinor: number
  promoCodeId?: number
  requestId?: string
}) {
  const { lines, branch, address, slot, totalMinor, promoCodeId, onlineAppointment, requestId } = input
  const service = lines[0]?.service
  if (!service) throw new Error('Couldn’t load this service.')
  const branchId = branch?.id ?? 0
  const { start, end } = slotTimes(slot)
  const bookingType = onlineAppointment ? 2 : service.bookingTypeId ?? (Number(service.raw.booking_type_id) || 1)
  const atBranch = branchId > 0 && bookingType === 1
  const needsAddress = !onlineAppointment && !atBranch
  const addressId = needsAddress ? Number(address?.id) : 0
  if (lines.some(line => line.service.vendorId !== service.vendorId || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 10
      || ![line.service.serviceId, line.service.categoryId, line.service.vendorId, line.service.serviceVendorMapId]
        .every(id => Number.isSafeInteger(id) && id > 0))
    || (needsAddress && (!Number.isSafeInteger(addressId) || addressId < 1 || !address?.address))) {
    throw new Error('Couldn’t load the service or address. Try again.')
  }
  const accessToken = await readAccessToken()
  if (!accessToken || !await hasUserSession()) throw new Error('Your session has expired. Please sign in again.')

  if (!requestId) {
    // The older checkout API has no request ID. Recover a pending booking before retrying it.
    const pending = await getBookings(undefined, { status: 5, accessToken })
    const existing = pending.find(booking =>
      isPendingTapBooking(booking) && booking.providerId === service.vendorId
      && booking.services.length === 1 && booking.services[0]?.serviceVendorMapId === service.serviceVendorMapId
      && bookingTime(booking.appointmentStart) === start && bookingTime(booking.appointmentEnd) === end
      && Number(record(booking.raw.booking_detail).booking_address_id || 0) === addressId
      && Number(booking.raw.promo_code_id || 0) === (promoCodeId ?? 0)
      && amountMinor(booking.price) === totalMinor,
    )
    if (existing) return existing.id
  }

  const profile = await getProfile(accessToken)
  const userName = profile.name || profile.email || profile.phone
  if (!profile.id || !userName) throw new Error('Please complete your profile before booking.')
  try {
    const result = await request<{ booking_id?: unknown }>('add-booking', {
      accessToken,
      json: {
        service_vendor_mapp_id: service.serviceVendorMapId,
        user_id: profile.id,
        provider_id: service.vendorId,
        booking_type: bookingType,
        booking_date_time: start,
        booking_end_datetime: end,
        vendor_branch_id: branchId || undefined,
        booking_address_id: addressId || undefined,
        booking_address: needsAddress ? address?.address : undefined,
        location: onlineAppointment ? 'Online' : atBranch ? branch?.name : address?.title || address?.address,
        payment_type: 'online',
        promo_code_id: promoCodeId,
        expected_total_minor: totalMinor,
        checkout_request_id: requestId,
        services: lines.map(({ service: item, quantity }) => ({
          user_id: profile.id,
          service_id: item.serviceId,
          provider_id: item.vendorId,
          service_type_id: bookingType,
          category_id: item.categoryId,
          service_vendor_mapp_id: item.serviceVendorMapId,
          category_name: item.category,
          name: item.name,
          user_name: userName,
          service_name: item.name,
          service_type_name: item.name,
          provider_name: item.provider,
          quantity,
        })),
      },
    })
    if (/^[1-9]\d*$/.test(String(result?.booking_id))) return String(result.booking_id)
  } catch (error) {
    if (!(error instanceof HelpyApiError) || (error.status !== 0 && error.status < 500)) throw error
  }
  throw new Error(requestId ? 'Couldn’t save the booking. Try again.'
    : 'Check My bookings to see whether your reservation was saved before trying again.')
}

function safeHttpsUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https:\/\/[a-z\d.-]+(?::\d+)?(?:[/?#]|$)/i.test(value) && !/[\s\\]/.test(value)
}

function readCheckout(payload: Record<string, unknown>, booking: HelpyBooking): TapCheckout {
  const result = record(payload.resultObj)
  const hosted = record(payload.tapHostedCharge)
  const config = record(payload.tapConfig)
  const order = record(config.order)
  const gateway = record(config.gateway)
  const charge = record(record(config.transaction).charge)
  const total = amountMinor(booking.price)

  if (payload.gateway !== 'tap' || payload.hasError !== false
    || (payload.mode !== tapMode && !(tapMode === 'live' && payload.mode === undefined))
    || (typeof hosted.live_mode === 'boolean' && hosted.live_mode !== (tapMode === 'live'))
    || !Number.isSafeInteger(total) || total <= 0 || amountMinor(result.amount) !== total || result.currency !== 'QAR') {
    throw new Error(paymentUnavailable)
  }

  if (result.payUrl || Object.keys(hosted).length > 0) {
    if (payload.mode !== tapMode && hosted.live_mode !== true) throw new Error(paymentUnavailable)
    const status = String(hosted.status ?? result.status ?? '').toUpperCase()
    if (!result.payUrl || ['CAPTURED', 'SUCCESS', 'PAID', 'AUTHORIZED'].includes(status)) return { kind: 'checking' }
    if (!safeHttpsUrl(result.payUrl)) throw new Error(paymentUnavailable)
    return { kind: 'hosted', url: result.payUrl }
  }

  if (!String(gateway.publicKey ?? '').startsWith(`pk_${tapMode}_`) || !gateway.merchantId
    || typeof config.hashString !== 'string' || !config.hashString
    || order.currency !== 'QAR' || amountMinor(order.amount) !== total || amountMinor(config.amount) !== total
    || String(record(charge.metadata).booking_id) !== booking.id || !record(charge.reference).idempotent
    || !safeHttpsUrl(charge.post) || record(config.transaction).mode !== 'charge') {
    throw new Error(paymentUnavailable)
  }
  return { kind: 'native', config }
}

export async function getTapCheckout(booking: HelpyBooking): Promise<TapCheckout> {
  if (!isPendingTapBooking(booking)) throw new Error('This booking is no longer awaiting payment.')
  if (!await hasUserSession()) throw new Error('Your session has expired. Please sign in again.')

  const payment = record(booking.raw.payment)
  const saved = payment.payment_json
  const savedPayload = saved ? record(typeof saved === 'string' ? JSON.parse(saved) : saved) : undefined
  // A webhook result is reconciled through the booking status, even if the time is now taken.
  if (savedPayload?.charge && !savedPayload.gateway) return { kind: 'checking' }
  const savedCheckout = savedPayload && readCheckout(savedPayload, booking)
  if (savedCheckout?.kind === 'checking') return savedCheckout

  if (!booking.raw.checkout_request_id) {
    const start = bookingTime(booking.appointmentStart)
    const service = booking.services[0]
    if (!start || booking.services.length !== 1 || !service?.serviceVendorMapId || !booking.providerId) {
      throw new Error(paymentUnavailable)
    }
    const date = start.slice(0, 10)
    const slots = await getVendorAvailability(booking.providerId, service.serviceVendorMapId, date)
    if (!slots.some(slot => isAvailable(slot) && slot.date === date && slot.slot.trim().startsWith(start.slice(11, 16)))) {
      throw new Error('This time is no longer available. If you’ve already paid, get help with this booking.')
    }

    const createdAt = Date.parse(String(payment.created_at ?? booking.raw.created_at ?? ''))
    const expired = Date.now() - createdAt >= 24 * 60 * 60 * 1000
    if (expired && savedCheckout?.kind !== 'hosted') throw new Error('This payment session has expired. Get help with this booking.')
    if (savedCheckout) return savedCheckout
  }

  const payload = record(await request('tap/create', { json: { booking_id: booking.id, use_sdk_payment: supportsTapSdk } }))
  // An existing webhook result means Tap has already processed this checkout.
  if (payload.charge && !payload.gateway) return { kind: 'checking' }
  return readCheckout(payload, booking)
}
