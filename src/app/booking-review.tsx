import { useAppLanguage } from '../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { randomUUID } from 'expo-crypto'
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { BookingSheet } from '../components/booking/BookingSheet'
import { BookingButton, BookingFooter, BookingHeader, BookingImage, bookingColors, ui, type Icon } from '../components/booking/BookingUI'
import { TimePicker } from '../components/booking/TimePicker'
import {
  bookingNumber, changeQuantity, clearCheckout, clearCheckoutDeals, dateLabel, dayAfter, money, saveLocalBooking,
  serviceMinutes, timeLabel, timeRange, today, useCheckoutLines, type CheckoutLine, type LocalBooking, type Slot,
} from '../lib/booking'
import { cartItems, getCheckoutAvailability } from '../lib/booking-availability'
import { localBookingPayments, sandboxServerBookings } from '../lib/booking-config'
import { coordinatesOf, selectBookingBranch, type Point } from '../lib/distance'
import { availableDeviceLocation } from '../lib/geocoding'
import { addressCoordinates, confirmSandboxBooking, getDealQuote, getServiceBranches, getServiceDetails, HelpyApiError, loadAddresses, type CheckoutQuote, type DealQuote, type HomeAddress, type ServiceBranch } from '../lib/helpy-api'
import { beginAddAddressDraft, consumePendingAddressSelection } from '../lib/address-draft'
import { hasUserSession, readSelectedAddressId } from '../lib/session'
import { createTapBooking, getTapBookingTotal, queueTapCheckout } from '../lib/tap-booking'
import { colors, radius, space } from '../lib/theme'

type Sheet = 'branch' | 'address' | 'test-address' | 'card' | 'test-card' | 'declined'
type TestResult = 'confirmed' | 'requested' | 'declined'
const NO_BRANCHES: ServiceBranch[] = []
const branchLocationTimeout = 2_500
const priceOf = (base: number, offer?: ServiceBranch) => offer ? offer.price_minor / 100 : base

async function checkoutDealQuotes(lines: CheckoutLine[], branchId?: number) {
  const quotes = await Promise.all(lines.flatMap(({ service, deal }) => deal ? [
    getDealQuote(service.serviceVendorMapId, deal.promoCodeId, branchId)
      .then(quote => [service.serviceVendorMapId, quote] as const),
  ] : []))
  return Object.fromEntries(quotes) as Record<number, DealQuote>
}

export default function CheckoutScreen() {
  const { t, direction, rtl } = useAppLanguage()
  const navigation = useNavigation()
  const params = useLocalSearchParams<{ vendorId?: string; serviceVendorMapId?: string; vendorBranchId?: string; date?: string; slot?: string }>()
  const [legacyVendor, setLegacyVendor] = useState(0)
  const vendorId = Number(params.vendorId) || legacyVendor
  const lines = useCheckoutLines(vendorId)
  const firstDate = useMemo(() => dayAfter(today()), [])
  const [date, setDate] = useState(() => {
    const incoming = params.date
    return incoming && Array.from({ length: 30 }, (_, index) => dayAfter(firstDate, index)).includes(incoming) ? incoming : firstDate
  })
  const [selection, setSelection] = useState<Slot | undefined>(params.date && params.slot ? { slot: params.slot, date: params.date, isAvailable: 0 } : undefined)
  const [branchId, setBranchId] = useState(Number(params.vendorBranchId) || 0)
  const [branchOffers, setBranchOffers] = useState<{ key: string; values: ServiceBranch[][] }>()
  const [branchFailure, setBranchFailure] = useState('')
  const [addressId, setAddressId] = useState('')
  const [addresses, setAddresses] = useState<HomeAddress[]>()
  const [deviceLocation, setDeviceLocation] = useState<Point | null>()
  const [signedIn, setSignedIn] = useState<boolean>()
  const [testAddresses, setTestAddresses] = useState<HomeAddress[]>([])
  const [addressName, setAddressName] = useState('')
  const [addressLine, setAddressLine] = useState('')
  const [addressError, setAddressError] = useState(false)
  const [slots, setSlots] = useState<{ key: string; values: Slot[]; quote?: CheckoutQuote }>()
  const [slotFailure, setSlotFailure] = useState<{ key: string; message: string }>()
  const [taken, setTaken] = useState('')
  const [excludedSlot, setExcludedSlot] = useState('')
  const [revision, setRevision] = useState(0)
  const [sheet, setSheet] = useState<Sheet>()
  const [choice, setChoice] = useState('')
  const [busy, setBusy] = useState(false)
  const paying = useRef(false)
  const checkoutAttempt = useRef<{ key: string; id: string } | undefined>(undefined)
  const afterSheetDismiss = useRef<(() => void) | undefined>(undefined)
  const [initialError, setInitialError] = useState('')
  const [livePrice, setLivePrice] = useState<{ key: string; totalMinor: number }>()
  const [paymentNotice, setPaymentNotice] = useState('')
  const [priceResult, setPriceResult] = useState<{ key: string; quotes?: Record<number, DealQuote>; error?: string; changed?: boolean }>()

  useEffect(() => {
    if (params.vendorId || !params.serviceVendorMapId) return
    let active = true
    void getServiceDetails(Number(params.serviceVendorMapId)).then(service => {
      if (!active || !service.vendorId) return
      changeQuantity(service, 1)
      setLegacyVendor(service.vendorId)
    }).catch(() => { if (active) setInitialError('Couldn’t load this service.') })
    return () => { active = false }
  }, [params.vendorId, params.serviceVendorMapId])

  const linesKey = lines.map(line => line.service.serviceVendorMapId).join(',')
  const branchesKey = `${linesKey}/${revision}`
  const branchError = branchFailure === branchesKey ? 'Couldn’t check branches. Try again.' : ''
  useEffect(() => {
    if (!lines.length) return
    let active = true
    void Promise.all(lines.map(({ service }) => getServiceBranches(service.serviceVendorMapId)))
      .then(values => { if (active) setBranchOffers({ key: branchesKey, values }) })
      .catch(() => { if (active) setBranchFailure(branchesKey) })
    return () => { active = false }
    // Changing quantity does not change the list of branches or each unit's rate.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchesKey])

  useFocusEffect(useCallback(() => {
    let active = true
    if (!localBookingPayments) void hasUserSession().then(value => {
      if (active) setSignedIn(value)
    }).catch(() => { if (active) setSignedIn(false) })
    void Promise.all([loadAddresses(), readSelectedAddressId().catch(() => null)]).then(([rows, saved]) => {
      if (!active) return
      setAddresses(rows)
      const added = consumePendingAddressSelection()
      if (added && rows.some(item => item.id === added.addressId)) setAddressId(added.addressId)
      else if (saved) setAddressId(current => current || saved)
      setAddressError(false)
    }).catch(() => { if (active) setAddressError(true) })
    return () => { active = false }
  }, []))

  const entries = branchOffers?.key === branchesKey ? branchOffers.values : undefined
  const branches = entries?.[0]?.filter(offer => entries.every(offers => offers.some(item => item.id === offer.id))) ?? NO_BRANCHES
  const bookingType = lines[0]?.service.bookingTypeId ?? (Number(lines[0]?.service.raw.booking_type_id) || 1)
  const allAddresses = [...(addresses ?? []), ...testAddresses]
  const address = allAddresses.find(item => item.id === addressId) ?? allAddresses.find(item => item.isDefault) ?? allAddresses[0]
  const savedLocation = addressCoordinates(address)
  const canRankBranches = bookingType === 1 && branches.length > 1 && branches.some(coordinatesOf)
  const waitingForLocation = canRankBranches && !branches.some(offer => offer.id === branchId)
    && !savedLocation && deviceLocation === undefined
  const addressesResolved = addresses !== undefined || addressError

  useEffect(() => {
    if (!waitingForLocation) return
    let active = true
    function finish(point?: Point) {
      if (!active) return
      active = false
      clearTimeout(timer)
      setDeviceLocation(point ?? null)
    }
    const timer = setTimeout(finish, branchLocationTimeout)
    if (addressesResolved) void availableDeviceLocation().then(finish).catch(() => finish())
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [addressesResolved, waitingForLocation])

  const branch = waitingForLocation ? undefined
    : selectBookingBranch(branches, branchId, canRankBranches ? savedLocation ?? deviceLocation ?? undefined : undefined)
  const requiresBranch = entries?.some(values => values.length > 0)
  const selectedBranch = Number(branch?.id) || 0
  const canLoadTimes = !!entries && (!requiresBranch || !!selectedBranch)
  const rowOffer = (index: number) => entries?.[index]?.find(offer => offer.id === branch?.id)
  const hasDeals = lines.some(line => line.deal)
  const priceKey = `${selectedBranch}/${revision}/${lines.map(({ service, deal }) => `${service.serviceVendorMapId}:${deal?.promoCodeId ?? ''}`).join(',')}`
  const priceState = hasDeals && priceResult?.key === priceKey ? priceResult : undefined
  const pricesReady = !hasDeals || Boolean(priceState?.quotes)
  const unitPrice = (line: CheckoutLine, index: number) => priceState?.quotes?.[line.service.serviceVendorMapId]?.price
    ?? priceOf(line.service.price, rowOffer(index))
  const estimatedTotal = lines.reduce((sum, line, index) => sum + Math.round(unitPrice(line, index) * 100) * line.quantity, 0) / 100
  useEffect(() => {
    if (!canLoadTimes || !hasDeals) return
    let active = true
    void checkoutDealQuotes(lines, selectedBranch || undefined).then(quotes => {
      if (active) setPriceResult({ key: priceKey, quotes })
    }).catch(cause => {
      if (active) setPriceResult({ key: priceKey, error: cause instanceof Error ? cause.message : 'Couldn’t check the deal price.' })
    })
    return () => { active = false }
    // The price key tracks the service, promotion and branch for each unit quote.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canLoadTimes, hasDeals, priceKey])
  const count = lines.reduce((sum, line) => sum + line.quantity, 0)
  const schedule = useMemo(() => lines.map((line, index) => ({
    serviceVendorMapId: line.service.serviceVendorMapId,
    quantity: line.quantity,
    minutes: entries?.[index]?.find(offer => offer.id === selectedBranch)?.duration_minutes ?? serviceMinutes(line.service),
  })), [entries, lines, selectedBranch])
  const promoCodeId = lines.find(line => line.deal)?.deal?.promoCodeId
  const slotKey = `${branchesKey}/${selectedBranch}/${date}/${promoCodeId ?? ''}/${schedule.map(line => line.quantity).join(',')}/${excludedSlot}`
  const currentSlots = slots?.key === slotKey ? slots.values : undefined
  const quote = slots?.key === slotKey ? slots.quote : undefined
  const onlineAppointment = quote?.digital_booking ?? (lines.length > 0 && lines.every(line => line.service.bookingTypeId === 2))
  const atBranch = Boolean(branch && bookingType === 1)
  const hasLocation = onlineAppointment || atBranch || Boolean(address)
  const liveTotalMinor = count === 1 && livePrice?.key === priceKey ? livePrice.totalMinor : undefined
  const total = liveTotalMinor !== undefined ? liveTotalMinor / 100 : quote ? quote.total_minor / 100 : estimatedTotal
  const slotError = slotFailure?.key === slotKey ? slotFailure.message : ''
  useEffect(() => {
    if (!canLoadTimes || !schedule.length) return
    let active = true
    void getCheckoutAvailability(vendorId, date, schedule, selectedBranch || undefined, promoCodeId)
      .then(({ slots: values, quote }) => {
        if (active) setSlots({ key: slotKey, quote, values: values.filter(item => item.slot !== excludedSlot) })
      })
      .catch(cause => { if (active) setSlotFailure({ key: slotKey, message: cause instanceof Error ? cause.message : 'Check your connection and try again.' }) })
    return () => { active = false }
  }, [canLoadTimes, date, excludedSlot, promoCodeId, schedule, selectedBranch, slotKey, vendorId])

  const chosen = currentSlots?.find(item => item.date === selection?.date && item.slot === selection?.slot)
  const liveReservation = quote?.tap_checkout === true && Boolean(chosen?.bookingStart && chosen.bookingEnd)
    && (quote.vendor_branch_id ?? 0) === selectedBranch
  const liveSingleService = quote?.tap_checkout === undefined && count === 1 && !requiresBranch
  const canContinue = Boolean(chosen && pricesReady && !busy && !branchError && (
    localBookingPayments
      ? total > 0 && hasLocation && (!sandboxServerBookings || quote && chosen.bookingStart && chosen.bookingEnd)
      : signedIn && total >= 0 && hasLocation && (liveReservation || liveSingleService)
  ))

  function setDay(day: string) {
    if (day === date || paying.current) return
    setDate(day)
    setPaymentNotice('')
    setSelection(undefined)
    setTaken('')
    setExcludedSlot('')
  }

  function setQuantity(index: number, delta: number) {
    if (paying.current) return
    changeQuantity(lines[index].service, delta)
    setPaymentNotice('')
    setSelection(undefined)
    setTaken('')
    setExcludedSlot('')
  }

  function markTaken(slot: Slot) {
    setSheet(undefined)
    setSelection(undefined)
    setTaken(timeLabel(slot.slot.split('-')[0]))
    setExcludedSlot(slot.slot)
    setRevision(value => value + 1)
  }

  function showPaymentBooking(id: string, totalMinor: number) {
    if (!navigation.isFocused()) return
    clearCheckout(vendorId)
    queueTapCheckout(id, totalMinor)
    router.replace({ pathname: '/booking-detail', params: { id } })
  }

  async function openPayment() {
    if (!canContinue || !chosen || paying.current) return
    paying.current = true
    setBusy(true)
    setPaymentNotice('')
    try {
      if (!localBookingPayments && liveReservation && quote) {
        // The server revalidates the price and acquires the slot in the same transaction.
        const key = JSON.stringify([slotKey, chosen.slot, address?.id, quote.total_minor])
        const attempt = checkoutAttempt.current?.key === key ? checkoutAttempt.current : { key, id: randomUUID() }
        checkoutAttempt.current = attempt
        const id = await createTapBooking({ lines, branch, address, onlineAppointment, slot: chosen,
          totalMinor: quote.total_minor, promoCodeId, requestId: attempt.id })
        showPaymentBooking(id, quote.total_minor)
        return
      }
      const refreshed = await getCheckoutAvailability(vendorId, date, schedule, selectedBranch || undefined, promoCodeId)
      const lastSlot = refreshed.slots.find(item => item.slot === chosen.slot && item.date === chosen.date)
      if (!lastSlot) {
        markTaken(chosen)
        return
      }
      if (refreshed.quote?.digital_booking !== undefined && refreshed.quote.digital_booking !== onlineAppointment) {
        setSlots({ key: slotKey, values: refreshed.slots, quote: refreshed.quote })
        setPaymentNotice('Booking details changed. Review them and try again.')
        return
      }
      if (!localBookingPayments && liveSingleService && (onlineAppointment || address)) {
        const service = lines[0].service
        const totalMinor = await getTapBookingTotal(service.serviceVendorMapId, promoCodeId)
        if (totalMinor !== Math.round(total * 100)) {
          setLivePrice({ key: priceKey, totalMinor })
          setPaymentNotice('The service price changed. Review the booking again.')
          return
        }
        if (!navigation.isFocused()) return
        const id = await createTapBooking({ lines, address, onlineAppointment, slot: lastSlot, totalMinor, promoCodeId })
        showPaymentBooking(id, totalMinor)
        return
      }
      if (sandboxServerBookings && refreshed.quote && lastSlot.bookingStart && lastSlot.bookingEnd) {
        if (refreshed.quote.total_minor !== quote?.total_minor) {
          setSlots({ key: slotKey, values: refreshed.slots, quote: refreshed.quote })
          setSlotFailure({ key: slotKey, message: 'The service price changed. Review the booking again.' })
          return
        }
        const id = await confirmSandboxBooking({
          services: cartItems(schedule), providerId: vendorId, bookingType: onlineAppointment ? 2 : bookingType,
          branchId: selectedBranch || undefined, addressId: onlineAppointment || atBranch ? undefined : Number(address?.id) || undefined,
          location: onlineAppointment ? t('Online') : (atBranch ? branch?.name : address?.title) || t('Services'),
          start: lastSlot.bookingStart, end: lastSlot.bookingEnd, expectedTotalMinor: quote.total_minor, promoCodeId,
        })
        clearCheckout(vendorId)
        router.replace({ pathname: '/booking-detail', params: { id } })
        return
      }
      if (hasDeals) {
        try {
          const quotes = await checkoutDealQuotes(lines, selectedBranch || undefined)
          const changed = Object.entries(quotes).some(([id, quote]) => quote.price !== priceState?.quotes?.[Number(id)]?.price)
          if (changed) {
            setPriceResult({ key: priceKey, quotes, changed })
            return
          }
        } catch (cause) {
          setPriceResult({ key: priceKey, error: cause instanceof Error ? cause.message : 'Couldn’t check the deal price.' })
          return
        }
      }
      setSheet('card')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Couldn’t check that time. Try again.'
      if (localBookingPayments) setSlotFailure({ key: slotKey, message })
      else {
        setPaymentNotice(message)
        if (liveReservation && cause instanceof HelpyApiError && [400, 422].includes(cause.status)) {
          setSelection(undefined)
          setRevision(value => value + 1)
        }
      }
    } finally {
      paying.current = false
      setBusy(false)
    }
  }

  function finishTestPayment(testResult: TestResult) {
    if (!localBookingPayments || !chosen || !pricesReady || paying.current) return
    if (testResult === 'declined') {
      setSheet('declined')
      return
    }
    paying.current = true
    setBusy(true)
    const result: Omit<LocalBooking, 'id' | 'respondBy'> = {
      lines: lines.map((line, index) => ({ ...line, service: { ...line.service, price: unitPrice(line, index) } })),
      schedule, branchId: selectedBranch || undefined,
      date: chosen.date, slot: chosen.slot, total, status: testResult,
      location: onlineAppointment ? '' : branch?.name ?? address?.title ?? '',
      address: onlineAppointment ? '' : branch?.address ?? address?.address ?? '',
    }
    const id = saveLocalBooking(result)
    dismissSheetThen(() => {
      clearCheckout(vendorId)
      router.replace({ pathname: '/booking-detail', params: { id } })
    })
  }

  function dismissSheetThen(action: () => void) {
    afterSheetDismiss.current = action
    setSheet(undefined)
  }

  function openLocation(which: 'branch' | 'address', selected: string) {
    if (paying.current) return
    setChoice(selected)
    setSheet(which)
  }

  const paymentAmount = <View style={styles.subtotal}><Text style={ui.copy}>{t('Payment amount')}</Text><Text style={ui.label}>{money(total)}</Text></View>
  const titles: Record<Sheet, string> = {
    branch: 'Choose a branch', address: 'Choose an address', 'test-address': 'Add an address', card: 'Pay by card',
    'test-card': 'Test card payment', declined: 'Card declined',
  }
  const footer = sheet === 'branch'
    ? <BookingButton label={t('Use this branch')} disabled={!choice} onPress={() => {
      const next = Number(choice)
      if (next !== branch?.id) {
        setBranchId(next)
        setSelection(undefined)
        setTaken('')
        setExcludedSlot('')
      }
      setSheet(undefined)
    }} />
    : sheet === 'address' ? <BookingButton label={t('Use this address')} disabled={!choice} onPress={() => { setAddressId(choice); setSheet(undefined) }} />
    : sheet === 'test-address' ? <BookingButton label={t('Save address')} disabled={!addressName.trim() || !addressLine.trim()} onPress={() => {
      const id = `test-address-${testAddresses.length}`
      setTestAddresses(rows => [...rows, { id, title: addressName.trim(), address: addressLine.trim(), isDefault: false, raw: {} }])
      setChoice(id)
      setSheet('address')
    }} />
    : sheet === 'card' ? <BookingButton label={t('Continue to card payment')} onPress={() => setSheet('test-card')} />
    : sheet === 'declined' ? <BookingButton label={t('Try payment again')} onPress={() => void openPayment()} />
    : undefined

  return <SafeAreaView style={[ui.screen, { direction }]} edges={['left', 'right']}>
    <BookingHeader title={t('Checkout')} />
    <ScrollView contentContainerStyle={[ui.content, styles.checkoutContent]} keyboardShouldPersistTaps="handled">
      {!lines.length ? <Text style={ui.copy}>{t(initialError || (params.serviceVendorMapId && !legacyVendor ? 'Loading service…' : 'Select a service to start your booking.'))}</Text> : <>
        <Text accessibilityRole="header" style={ui.title}>{t('{count} {services}', { count: bookingNumber(count), services: t(count === 1 ? 'service' : 'services') })}</Text>
        <View style={styles.items}>
          {lines.map((line, index) => <View key={line.service.serviceVendorMapId} style={[styles.item, index > 0 && styles.itemDivider]}>
            <BookingImage uri={line.service.image} style={styles.thumbnail} placeholder />
            <View style={styles.grow}>
              <Text style={ui.label}>{line.service.name}</Text>
              <Text style={ui.copy}>{line.deal && !pricesReady ? priceState?.error ? t('Deal unavailable') : t('Checking deal price…')
                : money((liveTotalMinor ?? quote?.services.find(item => item.service_vendor_mapp_id === line.service.serviceVendorMapId)?.total_minor
                  ?? Math.round(unitPrice(line, index) * 100) * line.quantity) / (100 * line.quantity))}</Text>
            </View>
            <View style={styles.stepper}>
              <Stepper icon="remove" label={t('Remove one {service}', { service: line.service.name })} onPress={() => setQuantity(index, -1)} disabled={busy} />
              <Text style={ui.label} accessibilityLabel={t('Quantity {count}', { count: bookingNumber(line.quantity) })}>{bookingNumber(line.quantity)}</Text>
              <Stepper icon="add" label={t('Add one {service}', { service: line.service.name })} onPress={() => setQuantity(index, 1)} disabled={busy || line.quantity >= 10} />
            </View>
          </View>)}
        </View>
        {priceState?.error ? <View style={styles.priceNotice}>
          <Text accessibilityRole="alert" style={ui.copy}>{t(priceState.error)}</Text>
          <Pressable accessibilityRole="button" onPress={() => setRevision(value => value + 1)} style={ui.linkButton}><Text style={ui.link}>{t('Check deal again')}</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => clearCheckoutDeals(vendorId)} style={ui.linkButton}><Text style={ui.link}>{t('Use regular prices')}</Text></Pressable>
        </View> : priceState?.changed ? <Text accessibilityRole="alert" style={ui.copy}>{t('Your deal price changed. Review the updated subtotal.')}</Text> : null}
        <Pressable accessibilityRole="button" disabled={busy} style={ui.linkButton} onPress={() => router.push({
          pathname: '/business-detail', params: { vendorId: String(vendorId), browse: '1' },
        })}><Text style={ui.link}>{t('+  Add services')}</Text></Pressable>
        {branchError ? <Pressable accessibilityRole="button" onPress={() => setRevision(value => value + 1)}>
          <Text style={ui.link}>{t(branchError)}</Text>
        </Pressable> : !entries || waitingForLocation ? <ActivityIndicator accessibilityLabel={t('Checking branches')} color={colors.blue} />
          : branch ? <LocationRow icon="location-outline" label={t('Branch')} value={branch.name}
            onPress={() => openLocation('branch', String(branch.id))} />
          : requiresBranch ? <Text accessibilityRole="alert" style={ui.copy}>{t('These services aren’t available together at one branch.')}</Text> : null}
        {onlineAppointment ? <View style={styles.location}>
          <View style={styles.optionIcon}><Ionicons name="laptop-outline" size={22} color={colors.blue} /></View>
          <Text style={ui.label}>{t('Online')}</Text>
        </View> : null}
        {entries && !waitingForLocation && !atBranch && !onlineAppointment && <LocationRow icon="home-outline" label={t('Saved address')}
          value={address?.title ?? (addressError ? t('Couldn’t load addresses') : t('Choose an address'))}
          onPress={() => openLocation('address', address?.id ?? '')} />}
        <View style={ui.rule} />
        <TimePicker firstDate={firstDate} date={date} slots={currentSlots ?? []} selected={chosen?.slot ?? ''}
          loading={!branchError && !slotError && !currentSlots && (waitingForLocation || !(entries && requiresBranch && !branch))}
          error={branchError || slotError} taken={taken} onDate={setDay}
          onTime={slot => {
            if (paying.current) return
            if (selectedBranch) setBranchId(selectedBranch)
            setSelection(slot)
            setTaken('')
            setPaymentNotice('')
          }}
          retry={() => setRevision(value => value + 1)} />
      </>}
    </ScrollView>
    {lines.length ? <BookingFooter>
      {chosen ? <Text style={ui.label}>{dateLabel(chosen.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {timeRange(chosen.slot)}</Text> : null}
      <View style={styles.subtotal}><Text style={ui.copy}>{t('Subtotal')}</Text><Text style={styles.total}>{pricesReady ? money(total) : '—'}</Text></View>
      {!localBookingPayments && quote?.tap_checkout === false ? <Text style={ui.copy}>{t('This branch requires provider approval to book.')}</Text> : null}
      {paymentNotice ? <Text accessibilityRole="alert" style={ui.copy}>{t(paymentNotice)}</Text> : null}
      {!localBookingPayments && signedIn === false
        ? <BookingButton label={t('Sign in to book')} onPress={() => router.push('/sign-in')} />
        : <BookingButton label={busy ? t('Checking availability…')
        : sandboxServerBookings ? t('Confirm test booking') : !localBookingPayments && total === 0 ? t('Confirm booking') : t('Continue to payment')}
        disabled={!canContinue} onPress={() => void openPayment()} />}
    </BookingFooter> : null}
    <BookingSheet title={sheet && titles[sheet]}
      titleIcon={sheet === 'declined' ? <Ionicons name="card-outline" size={27} color="#9c3328" /> : undefined}
      onClose={() => setSheet(undefined)} onDismiss={() => {
        const action = afterSheetDismiss.current
        afterSheetDismiss.current = undefined
        action?.()
      }} footer={footer}>
      {sheet === 'branch' && branches.map(item => <LocationOption key={item.id} icon="location-outline" label={item.name}
        value={item.address} selected={String(item.id) === choice} onSelect={() => setChoice(String(item.id))} />)}
      {sheet === 'address' && <>
        {allAddresses.map(item => <LocationOption key={item.id} icon={item.title === 'Office' ? 'briefcase-outline' : 'home-outline'}
          label={item.title} value={item.address} selected={item.id === choice} onSelect={() => setChoice(item.id)} />)}
        {addressError && <Text style={ui.copy}>{t('Couldn’t load saved addresses.')}</Text>}
        <Pressable accessibilityRole="button" style={ui.linkButton} onPress={() => {
          if (localBookingPayments) {
            setAddressName('')
            setAddressLine('')
            setSheet('test-address')
            return
          }
          beginAddAddressDraft(allAddresses.map(item => item.title))
          dismissSheetThen(() => router.push('/add-address'))
        }}><Text style={ui.link}>{t('+  Add new address')}</Text></Pressable>
      </>}
      {sheet === 'test-address' && localBookingPayments && <>
        <Text style={ui.label}>{t('Label')}</Text>
        <TextInput accessibilityLabel={t('Address label')} placeholder={t('e.g. Home')} value={addressName} onChangeText={setAddressName} maxLength={45} style={[styles.input, rtl && { textAlign: 'right' }]} />
        <Text style={ui.label}>{t('Address')}</Text>
        <TextInput accessibilityLabel={t('Address')} placeholder={t('Street or area')} value={addressLine} onChangeText={setAddressLine} maxLength={120} style={[styles.input, rtl && { textAlign: 'right' }]} />
      </>}
      {sheet === 'card' && <>
        <Text style={styles.paymentTotal}>{money(total)}</Text>
        <Text style={ui.copy}>{t('Total to pay')}</Text>
        <View style={ui.rule} />
        <View style={styles.inline}><Ionicons name="lock-closed-outline" size={19} color={colors.ink} />
          <Text style={[ui.copy, styles.grow]}>{t('Choose a simulated payment result for this booking.')}</Text></View>
      </>}
      {sheet === 'test-card' && localBookingPayments && <>
        <Text style={ui.copy}>{t('Choose an outcome for this test payment. No card details are needed.')}</Text>
        {([['confirmed', 'Approve and confirm booking'], ['requested', 'Approve and request booking'], ['declined', 'Decline card']] as const).map(([result, label]) =>
          <BookingButton key={result} label={label} outline onPress={() => finishTestPayment(result)} />)}
        {chosen && <Pressable accessibilityRole="button" style={ui.linkButton} onPress={() => markTaken(chosen)}>
          <Text style={ui.link}>{t('Simulate time taken')}</Text></Pressable>}
      </>}
      {sheet === 'declined' && <>
        <Text style={ui.copy}>{t('Your services are still selected.')}</Text>
        <View style={ui.rule} />{paymentAmount}
      </>}
    </BookingSheet>
  </SafeAreaView>
}

function Stepper({ icon, label, disabled, onPress }: { icon: 'add' | 'remove'; label: string; disabled: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
    disabled={disabled} onPress={onPress} style={styles.step}>
    <Ionicons name={icon} size={20} color={disabled ? colors.chevron : colors.ink} />
  </Pressable>
}

function LocationRow({ icon, label, value, onPress }: { icon: Icon; label: string; value: string; onPress: () => void }) {
  const { rtl } = useAppLanguage()
  return <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value}`} style={styles.location} onPress={onPress}>
    <Ionicons name={icon} size={24} color={bookingColors.copy} />
    <View style={styles.grow}><Text style={ui.label}>{label}</Text><Text style={ui.copy}>{value}</Text></View>
    <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={18} color={bookingColors.copy} />
  </Pressable>
}

function LocationOption({ icon, label, value, selected, onSelect }: { icon: Icon; label: string; value: string; selected: boolean; onSelect: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityLabel={`${label}, ${value}`} accessibilityState={{ checked: selected }} style={[styles.option, selected && styles.optionActive]} onPress={onSelect}>
    <View style={styles.optionIcon}><Ionicons name={icon} size={22} color={colors.ink} /></View>
    <View style={styles.grow}><Text style={ui.label}>{label}</Text><Text style={ui.copy}>{value}</Text></View>
    <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={23} color={selected ? colors.blue : bookingColors.copy} />
  </Pressable>
}

const styles = StyleSheet.create({
  checkoutContent: { gap: 10, paddingTop: space.md },
  items: { borderRadius: radius.xl, backgroundColor: bookingColors.surface, paddingHorizontal: space.md },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 9 },
  itemDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#dad6ce' },
  thumbnail: { width: 60, height: 58, borderRadius: radius.md },
  grow: { flex: 1, minWidth: 0 },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderRadius: radius.circle, borderColor: colors.sheetDivider, borderWidth: 1 },
  step: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  location: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: space.md },
  option: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: radius.md },
  optionActive: { backgroundColor: colors.categoryTint },
  optionIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: bookingColors.surface, borderRadius: radius.md },
  subtotal: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md },
  total: { color: colors.ink, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  paymentTotal: { color: colors.ink, fontSize: 32, fontWeight: '800' },
  priceNotice: { backgroundColor: colors.imageFallback, borderRadius: radius.md, padding: space.md },
  input: { minHeight: 48, paddingHorizontal: space.md, borderWidth: 1, borderColor: colors.sheetDivider, borderRadius: radius.md, color: colors.ink, fontSize: 16 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
})
