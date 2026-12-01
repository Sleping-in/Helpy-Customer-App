import { useAppLanguage } from '../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { router, useFocusEffect, useLocalSearchParams, useNavigation, type NativeStackNavigationProp } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, AppState, LayoutAnimation, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TurboModuleRegistry, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { BookingFeedbackSheet } from '../components/booking/BookingFeedbackSheet'
import { useReducedMotion } from '../components/auth/useReducedMotion'
import { BookingSheet } from '../components/booking/BookingSheet'
import { BookingStatusHero, BookingStatusSkeleton } from '../components/booking/BookingStatus'
import { BookingSummary } from '../components/booking/BookingSummary'
import { BookingTrackingActions, hasTrackingAction } from '../components/booking/BookingTrackingActions'
import { BookingTrackingPanel } from '../components/booking/BookingTrackingPanel'
import { BookingButton, BookingFooter, BookingHeader, bookingColors, ui } from '../components/booking/BookingUI'
import { openBookingChat } from '../components/booking/BookingChatButton'
import { ServiceTypeTag } from '../components/ServiceTypeTag'
import { hasProviderChat, useBookingChats } from '../lib/booking-chat'
import { TimePicker } from '../components/booking/TimePicker'
import {
  dateLabel, dayAfter, money, subscribeBookingUpdates, timeRange, today, updateBookingFeedItem, updateLocalBooking, useBookingFeed,
  useLocalBookings, type Slot,
} from '../lib/booking'
import { getCheckoutAvailability } from '../lib/booking-availability'
import { localBookingPayments } from '../lib/booking-config'
import { bookingDay, bookingRepeatTarget, bookingStatus, localBookingRecord } from '../lib/booking-status'
import { useBookingTracking } from '../lib/booking-tracking'
import {
  cancelBooking, getBookingCancellationReasons, getBookingDetails, getBookingRescheduleTimes,
  rescheduleBooking, type BookingCancellationReason, type HelpyBooking,
} from '../lib/helpy-api'
import { loadInAppBrowser } from '../lib/in-app-browser'
import { colors, radius, space } from '../lib/theme'
import { consumeTapCheckout, getTapCheckout, isPendingTapBooking, reconcileTapCharge, supportsTapSdk } from '../lib/tap-booking'

type TapAttempt = { bookingId: string; status: 'opening' | 'returned' | 'submitted'; notice?: string }
const TAP_CHECKOUT_ERROR = 'Tap couldn’t open or complete the payment. Get help with this booking if the issue continues.'

export default function BookingDetailScreen() {
  const { t, direction, language, rtl } = useAppLanguage()
  const reduceMotion = useReducedMotion()
  const { id } = useLocalSearchParams<{ id?: string }>()
  const navigation = useNavigation<NativeStackNavigationProp<{ 'booking-detail': undefined }>>()
  const [item, setItem] = useState<HelpyBooking>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [sheet, setSheet] = useState<'cancel' | 'reschedule' | 'review' | 'support' | 'help'>()
  const [newDate, setNewDate] = useState(() => dayAfter(today()))
  const [selected, setSelected] = useState<Slot>()
  const [availability, setAvailability] = useState<{ key: string; slots: Slot[] }>()
  const [availabilityError, setAvailabilityError] = useState('')
  const [availabilityRevision, setAvailabilityRevision] = useState(0)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [reasons, setReasons] = useState<BookingCancellationReason[]>()
  const [reasonError, setReasonError] = useState(false)
  const [reasonRetry, setReasonRetry] = useState(0)
  const [selectedReason, setSelectedReason] = useState<number>()
  const [pastHeader, setPastHeader] = useState(false)
  const [tapState, setTapState] = useState<TapAttempt>()
  const [checkingTapFor, setCheckingTapFor] = useState<string>()
  const focusedBookingId = useRef<string | undefined>(undefined)
  const tapAttempt = useRef<TapAttempt | undefined>(undefined)
  const hostedTapFor = useRef<string | undefined>(undefined)
  const headerHeight = useRef(0)
  const changing = useRef(false)
  const changeVersion = useRef(0)
  const openHelpAfterDismiss = useRef(false)
  const bookings = useLocalBookings()
  const feed = useBookingFeed()
  const local = localBookingPayments ? bookings.find(booking => booking.id === id) : undefined
  const localId = id?.startsWith('local-booking-')
  const booking = local ? localBookingRecord(local) : item?.id === id ? item : feed.items?.find(entry => entry.id === id)
  const { unread } = useBookingChats()
  const hasUnread = unread.some(entry => entry.booking.id === booking?.id)
  const status = booking && bookingStatus(booking)
  const requested = status === 'requested'
  const completed = status === 'completed'
  const closed = status === 'cancelled' || status === 'declined' || status === 'expired' || status === 'payment-failed'
  const pendingTap = Boolean(!localBookingPayments && booking && isPendingTapBooking(booking))
  const { tracking, stale: trackingStale, error: trackingError, saving: savingTracking, update: updateTracking } = useBookingTracking(
    closed || pendingTap ? undefined : booking?.id, language, !completed,
  )
  const trackingAction = hasTrackingAction(tracking, Boolean(booking && hasProviderChat(booking)))
  const currentTap = tapState?.bookingId === id ? tapState : undefined
  const openingTap = currentTap?.status === 'opening'
  const submittedTap = currentTap?.status === 'submitted'
  const checkingTap = Boolean(id && checkingTapFor === id)
  const waitingForTap = checkingTap || submittedTap
  const canManageLocal = local && (requested || status === 'confirmed') && local.date >= today()
  const canCancel = local ? Boolean(canManageLocal) : booking?.customerActions?.cancel === true
  const canReschedule = local ? Boolean(canManageLocal && !requested) : booking?.customerActions?.reschedule === true
  const canReview = completed && booking && !booking.reviewed && (local || (booking.providerId > 0 && booking.services.some(service => service.serviceVendorMapId > 0)))
  const canGetHelp = !local && (requested || status === 'confirmed' || status === 'in-progress' || status === 'awaiting-payment')
  const repeatTarget = bookingRepeatTarget(booking)
  const canBookAgain = Boolean(repeatTarget)
  const vendorId = local?.lines[0]?.service.vendorId
  const startDate = local ? dayAfter(today()) : today()
  const availabilityKey = `${id ?? ''}/${newDate}/${availabilityRevision}`
  const available = availability?.key === availabilityKey ? availability.slots : undefined
  const timeError = availabilityError === availabilityKey ? 'Couldn’t check available times. Try again.' : ''
  const refund = typeof booking?.raw.vendor_refund_state === 'string' ? booking.raw.vendor_refund_state.replace(/[-_]/g, ' ') : ''

  const trackedBookingState = tracking
    ? `${tracking.booking_status}/${tracking.active}/${tracking.scheduled_at ?? ''}` : ''
  const statusPoll = requested ? 5000
    : (status === 'confirmed' || status === 'in-progress') && (!tracking?.active || trackingStale) ? 8000 : undefined
  const pollInterval = pendingTap && waitingForTap ? checkingTap ? 3000 : 12000 : statusPoll

  useFocusEffect(useCallback(() => {
    if (localId) return
    if (!id) { setError('This booking is unavailable.'); return }
    focusedBookingId.current = id
    let active = true
    let pending: AbortController | undefined
    let refreshAgain = false
    let displayedStatus = status
    if (revision || trackedBookingState) setError('')
    function refresh(urgent = false) {
      if (!id || !active || changing.current || AppState.currentState === 'background') return
      if (pending) {
        refreshAgain ||= urgent
        return
      }
      const controller = new AbortController()
      pending = controller
      const timeout = setTimeout(() => controller.abort(), 12000)
      const version = changeVersion.current
      void getBookingDetails(id, language, controller.signal).then(result => {
        if (!active || version !== changeVersion.current) return
        if (result?.id === id) {
          const nextStatus = bookingStatus(result)
          if (displayedStatus && nextStatus !== displayedStatus && !reduceMotion && Platform.OS !== 'web') {
            LayoutAnimation.configureNext({
              duration: 230,
              update: { type: LayoutAnimation.Types.easeInEaseOut },
            })
          }
          displayedStatus = nextStatus
          setItem(current => ({ ...result, reviewed: result.reviewed || (current?.id === result.id && current.reviewed) }))
          updateBookingFeedItem(result)
          setError('')
        } else setError('Booking not found.')
      }).catch(() => {
        if (active && version === changeVersion.current) setError('Check your connection and try again.')
      })
        .finally(() => {
          clearTimeout(timeout)
          pending = undefined
          if (refreshAgain) {
            refreshAgain = false
            refresh()
          }
        })
    }
    refresh()
    const stopListening = subscribeBookingUpdates(id, () => refresh(true))
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return
      refresh()
      if (hostedTapFor.current === id) {
        hostedTapFor.current = undefined
        if (pendingTap) setCheckingTapFor(id)
      }
    })
    const poll = pollInterval ? setInterval(() => {
      if (AppState.currentState === 'active') refresh()
    }, pollInterval) : undefined
    const stop = pendingTap && checkingTap
      ? setTimeout(() => setCheckingTapFor(current => current === id ? undefined : current), 36000) : undefined
    return () => {
      active = false
      focusedBookingId.current = undefined
      pending?.abort()
      stopListening()
      subscription.remove()
      clearInterval(poll)
      clearTimeout(stop)
    }
  }, [checkingTap, id, language, localId, pendingTap, pollInterval, reduceMotion, revision, status, trackedBookingState]))

  const checkTapStatus = useCallback(() => {
    setCheckingTapFor(id)
    setRevision(value => value + 1)
  }, [id])

  const openTap = useCallback(async (expectedTotalMinor: number) => {
    if (!id || !canPresent() || tapAttempt.current?.status === 'opening'
      || (tapAttempt.current?.bookingId === id && tapAttempt.current.status === 'submitted')) return
    const attempt: TapAttempt = { bookingId: id, status: 'opening' }
    tapAttempt.current = attempt
    setTapState({ ...attempt })
    let checkAfterReturn = false

    function canPresent() {
      return focusedBookingId.current === id && (!supportsTapSdk || AppState.currentState === 'active')
    }

    function returned(message?: string, submitted = false) {
      // Tap can report success and close for the same checkout.
      if (tapAttempt.current !== attempt || attempt.status === 'submitted'
        || (attempt.status === 'returned' && !submitted)) return
      attempt.status = submitted ? 'submitted' : 'returned'
      setTapState({ ...attempt, notice: message })
      if (focusedBookingId.current !== id) return
      if (submitted || checkAfterReturn) checkTapStatus()
      else setRevision(value => value + 1)
    }

    try {
      const current = await getBookingDetails(id, language)
      if (!canPresent()) { returned(); return }
      if (!current || current.id !== id) throw new Error('Booking not found.')
      changeVersion.current += 1
      setItem(current)
      updateBookingFeedItem(current)
      if (!isPendingTapBooking(current)) { returned(); return }
      if (Math.round(current.price * 100) !== expectedTotalMinor) {
        returned('The service price changed. Review the booking again.')
        return
      }

      const checkout = await getTapCheckout(current)
      if (!canPresent()) { returned(); return }
      if (checkout.kind === 'checking') {
        returned(undefined, true)
      } else if (checkout.kind === 'hosted') {
        if (supportsTapSdk) {
          const browser = await loadInAppBrowser()
          if (!canPresent()) { returned(); return }
          if (!browser) throw new Error(TAP_CHECKOUT_ERROR)
          // Android reports the tab opening. AppState signals the return to Helpy.
          if (Platform.OS === 'android') hostedTapFor.current = id
          const result = await browser.openBrowserAsync(checkout.url, { createTask: false, dismissButtonStyle: 'done' })
            .catch(() => { throw new Error(TAP_CHECKOUT_ERROR) })
          if (result.type === browser.WebBrowserResultType.LOCKED) throw new Error(TAP_CHECKOUT_ERROR)
          checkAfterReturn = result.type !== browser.WebBrowserResultType.OPENED
        } else {
          hostedTapFor.current = id
          await Linking.openURL(checkout.url)
        }
        returned()
      } else {
        if (!supportsTapSdk) throw new Error('Open this booking in the Helpy app to pay with Tap.')
        if (!TurboModuleRegistry.get('CheckoutReactNative')) throw new Error(TAP_CHECKOUT_ERROR)
        const { startCheckout } = await import('checkout-react-native')
        if (!canPresent()) { returned(); return }
        const cardOptions = checkout.config.cardOptions as Record<string, unknown> | undefined
        startCheckout({
          ...checkout.config,
          language,
          ...(Platform.OS === 'android' ? { checkoutMode: 'popup' } : {}),
          cardOptions: { ...cardOptions, alternativeCardInputs: { cardScanner: false, cardNFC: false } },
        }, {
          onReady: () => {},
          onChargeCreated: () => { checkAfterReturn = true },
          onSuccess: result => {
            returned(undefined, true)
            if (current.raw.checkout_request_id) {
              void reconcileTapCharge(id, result).catch(() => { /* The booking also waits for Tap’s webhook. */ })
            }
          },
          onClose: () => returned(),
          onError: () => returned(TAP_CHECKOUT_ERROR),
        })
      }
    } catch (cause) {
      if (hostedTapFor.current === id) hostedTapFor.current = undefined
      returned(cause instanceof Error && cause.name !== 'SyntaxError'
        ? cause.message : 'Live Tap payment is unavailable for this booking.')
    }
  }, [checkTapStatus, id, language])

  useFocusEffect(useCallback(() => {
    if (!id || localId || localBookingPayments) return
    const totalMinor = consumeTapCheckout(id)
    if (totalMinor === undefined) return
    const start = () => {
      clearTimeout(fallback)
      if (tapAttempt.current?.bookingId !== id) void openTap(totalMinor)
    }

    // Wait for the booking screen to enter before Tap presents its own sheet.
    const fallback = setTimeout(start, 400)
    const unsubscribe = navigation.addListener('transitionEnd', ({ data }) => {
      if (!data.closing) start()
    })
    return () => { clearTimeout(fallback); unsubscribe() }
  }, [id, localId, navigation, openTap]))

  useEffect(() => {
    if (sheet !== 'reschedule' || !id || !canReschedule || (local && !vendorId)) return
    let active = true
    const times = local && vendorId
      ? getCheckoutAvailability(vendorId, newDate, local.schedule, local.branchId)
        .then(({ slots }) => slots.filter(slot => slot.date !== local.date || slot.slot !== local.slot))
      : getBookingRescheduleTimes(id, newDate)
    void times
      .then(slots => {
        if (active) setAvailability({ key: availabilityKey, slots })
      })
      .catch(() => { if (active) setAvailabilityError(availabilityKey) })
    return () => { active = false }
  }, [availabilityKey, canReschedule, id, local, newDate, sheet, vendorId])

  useEffect(() => {
    if (sheet !== 'cancel' || local || !canCancel) return
    let active = true
    void getBookingCancellationReasons().then(result => {
      if (active) setReasons(result)
    }).catch(() => { if (active) setReasonError(true) })
    return () => { active = false }
  }, [canCancel, local, reasonRetry, sheet])

  function openCancellation() {
    setNotice('')
    setReasons(undefined)
    setReasonError(false)
    setSelectedReason(undefined)
    setSheet('cancel')
  }

  function openReschedule() {
    if (!booking) return
    const day = bookingDay(booking)
    setNewDate(day >= startDate && day <= dayAfter(startDate, 29) ? day : startDate)
    setSelected(undefined)
    setAvailabilityRevision(value => value + 1)
    setNotice('')
    setSheet('reschedule')
  }

  function finishChange(message: string, updated?: HelpyBooking) {
    if (updated) {
      setItem(updated)
      updateBookingFeedItem(updated, { afterWrite: true })
      setError('')
    }
    setNotice(message)
    setSheet(undefined)
  }

  async function confirmNewTime() {
    if (!booking || !canReschedule || !selected || changing.current) return
    changing.current = true
    changeVersion.current += 1
    setSaving(true)
    setNotice('')
    try {
      if (local && vendorId) {
        const { slots } = await getCheckoutAvailability(vendorId, selected.date, local.schedule, local.branchId)
        if (!slots.some(slot => slot.date === selected.date && slot.slot === selected.slot)) {
          throw new Error('That time was taken. Choose another time.')
        }
        updateLocalBooking(local.id, { date: selected.date, slot: selected.slot })
        finishChange('Booking rescheduled.')
      } else if (!local && selected.bookingStart && selected.bookingEnd) {
        const start = selected.bookingStart
        const end = selected.bookingEnd
        const updated = await verifyBookingChange(
          () => rescheduleBooking(booking.id, start, end),
          { ...booking, date: selected.date, time: start, appointmentStart: start, appointmentEnd: end },
          current => current.appointmentStart === start && current.appointmentEnd === end,
        )
        finishChange('Booking rescheduled.', updated)
      }
    } catch (cause) {
      setNotice(changeError(cause))
      setSelected(undefined)
      setAvailabilityRevision(value => value + 1)
    } finally {
      changing.current = false
      setSaving(false)
    }
  }

  async function confirmCancellation() {
    if (!booking || !canCancel || changing.current) return
    if (local) {
      updateLocalBooking(local.id, { status: 'cancelled' })
      finishChange(requested ? 'Request cancelled.' : 'Booking cancelled.')
      return
    }
    if (!selectedReason) return
    changing.current = true
    changeVersion.current += 1
    setSaving(true)
    setNotice('')
    try {
      const updated = await verifyBookingChange(
        () => cancelBooking(booking.id, selectedReason),
        {
          ...booking,
          status: 'Cancelled',
          customerActions: { cancel: false, reschedule: false },
          raw: { ...booking.raw, booking_status: 3 },
        },
        current => bookingStatus(current) === 'cancelled',
      )
      finishChange(requested ? 'Request cancelled.' : 'Booking cancelled.', updated)
    } catch (cause) {
      setNotice(changeError(cause))
    } finally {
      changing.current = false
      setSaving(false)
    }
  }

  function closeSheet() {
    if (changing.current) return
    setSheet(undefined)
    setNotice('')
  }

  function bookAgain() {
    if (repeatTarget) router.push(repeatTarget)
  }

  const loading = !booking && !error && !localId

  return <SafeAreaView style={[ui.screen, !pastHeader && styles.blueInset, { direction }]} edges={['top', 'left', 'right']}>
    <ScrollView style={ui.screen} bounces={false} contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false} keyboardShouldPersistTaps="handled" scrollEventThrottle={16}
      onScroll={({ nativeEvent }) => {
        const passed = headerHeight.current > 0 && nativeEvent.contentOffset.y >= headerHeight.current - space.sm
        if (passed !== pastHeader) setPastHeader(passed)
      }}>
      <View onLayout={event => { headerHeight.current = event.nativeEvent.layout.height }}>
        <BookingHeader title={t('Booking details')} joinsHero={Boolean(booking) || loading} insetTop={false}
          statusBarStyle={pastHeader ? 'dark' : 'light'}
          back={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/bookings')} />
        {booking ? <BookingStatusHero booking={booking} tracking={tracking} /> : loading ? <BookingStatusSkeleton /> : null}
      </View>
      <View style={ui.content}>
        {booking ? <>
          {status === 'requested' ? <Text style={ui.label}>{t('Waiting for {provider} to confirm.', { provider: booking.provider })}</Text> : null}
          {status === 'declined' ? <Text style={ui.copy}>{t('{provider} declined this request.', { provider: booking.provider })}</Text> : null}
          {status === 'expired' ? <Text style={ui.copy}>{t('{provider} didn’t respond in time.', { provider: booking.provider })}</Text> : null}
          {status === 'payment-failed' ? <Text style={ui.copy}>{t('Tap couldn’t complete the payment for this booking.')}</Text> : null}
          {pendingTap ? <Text style={ui.copy} accessibilityLiveRegion="polite">{t(
            waitingForTap
              ? 'Waiting for Helpy to verify the payment.'
              : currentTap?.notice || 'Complete your payment with Tap to confirm this booking.',
          )}</Text> : null}
          {notice && !sheet ? <Text accessibilityLiveRegion="polite" style={ui.copy}>{t(notice)}</Text> : null}
          {error ? <Pressable accessibilityRole="button" style={styles.notice}
            onPress={() => setRevision(value => value + 1)}>
            <Text style={ui.copy}>{t('Couldn’t refresh this booking')}</Text><Text style={ui.link}>{t('Try again')}</Text>
          </Pressable> : null}
          {tracking ? <ServiceTypeTag bookingTypeId={tracking.booking_type_id} /> : null}
          <BookingSummary booking={booking} digital={tracking?.booking_type_id === 2} showAddress={!tracking?.destination?.address}
            tracking={tracking && (tracking.active || tracking.booking_status === 2)
              ? <BookingTrackingPanel key={booking.id} tracking={tracking} stale={trackingStale} /> : undefined} />
          {!trackingAction && hasProviderChat(booking) ? <Pressable accessibilityRole="button" accessibilityLabel={t('Message provider')}
            accessibilityHint={t('Opens messages with {provider} for this booking', { provider: booking.provider })}
            accessibilityValue={hasUnread ? { text: t('Unread message') } : undefined}
            onPress={() => openBookingChat(booking)} style={({ pressed }) => [styles.messageProvider, pressed && ui.pressed]}>
            <View style={styles.messageIcon}>
              <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.blue} accessible={false} />
              {hasUnread ? <View style={styles.messageUnread} /> : null}
            </View>
            <Text style={[ui.label, styles.messageLabel]}>{t('Message provider')}</Text>
            <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={18} color={colors.muted} accessible={false} />
          </Pressable> : null}
          {trackingAction && (canCancel || canReschedule || canGetHelp) ? <View style={styles.manageLinks}>
            {canReschedule ? <Pressable accessibilityRole="button" style={ui.linkButton} onPress={openReschedule}>
              <Text style={ui.link}>{t('Reschedule')}</Text>
            </Pressable> : null}
            {canCancel ? <Pressable accessibilityRole="button" style={ui.linkButton} onPress={openCancellation}>
              <Text style={ui.link}>{t('Cancel booking')}</Text>
            </Pressable> : null}
            {canGetHelp ? <Pressable accessibilityRole="button" style={ui.linkButton} onPress={() => setSheet('help')}>
              <Text style={ui.link}>{t('Get help with this booking')}</Text>
            </Pressable> : null}
          </View> : null}
          {refund ? <Text style={ui.copy}>{t('Refund {amount}', { amount: refund })}</Text> : null}
          {completed && canBookAgain ? <Pressable accessibilityRole="button" onPress={bookAgain} style={ui.linkButton}>
            <Text style={ui.link}>{t('Book again')}</Text>
          </Pressable> : null}
          {local && (requested || status === 'confirmed') ? <View style={styles.test}>
            <Text style={ui.label}>{t('Test booking controls')}</Text>
            {requested ? <>
              <BookingButton label={t('Accept request')} outline onPress={() => updateLocalBooking(local.id, { status: 'confirmed' })} />
              <BookingButton label={t('Decline request')} outline onPress={() => updateLocalBooking(local.id, { status: 'declined' })} />
              <Pressable accessibilityRole="button" style={ui.linkButton} onPress={() => updateLocalBooking(local.id, { status: 'expired' })}>
                <Text style={ui.link}>{t('Simulate request expiry')}</Text>
              </Pressable>
            </> : <BookingButton label={t('Mark completed in test')} outline onPress={() => updateLocalBooking(local.id, { status: 'completed' })} />}
          </View> : null}
        </> : error || localId ? <View style={styles.unavailable}>
          <Ionicons name="cloud-offline-outline" size={35} color={colors.blue} />
          <Text accessibilityRole="alert" style={[ui.title, styles.center]}>{t('Couldn’t load booking')}</Text>
          <Text style={[ui.copy, styles.center]}>{t(error || 'This test booking is no longer available.')}</Text>
          <BookingButton label={localId ? t('My bookings') : t('Try again')}
            onPress={() => localId ? router.replace('/(tabs)/bookings') : setRevision(value => value + 1)} />
        </View> : <View accessible accessibilityRole="progressbar" accessibilityLabel={t('Loading booking')} style={styles.loading}>
          <View style={[styles.skeleton, { height: 50 }]} />
          <View style={[styles.skeleton, { height: 50 }]} />
          <View style={[styles.skeleton, { height: 118 }]} />
        </View>}
      </View>
    </ScrollView>
    {tracking && booking ? <BookingTrackingActions key={booking.id} tracking={tracking}
      update={updateTracking} saving={savingTracking} error={trackingError} unread={hasUnread}
      onMessage={hasProviderChat(booking) ? () => openBookingChat(booking) : undefined} /> : null}
    {pendingTap && booking ? <BookingFooter>
      {!submittedTap ? <BookingButton label={openingTap ? t('Opening Tap…') : t('Pay {amount} with Tap', { amount: money(booking.price, language) })}
        disabled={openingTap || checkingTap} onPress={() => void openTap(Math.round(booking.price * 100))} /> : null}
      <Pressable accessibilityRole="button" style={styles.centerAction} onPress={() => setSheet('help')}>
        <Text style={ui.link}>{t('Get help with this booking')}</Text>
      </Pressable>
    </BookingFooter> : trackingAction ? null : canCancel || canReschedule ? <BookingFooter>
      {canReschedule ? <BookingButton label={t('Reschedule')} onPress={openReschedule} /> : null}
      {canCancel && requested ? <BookingButton label={t('Cancel request')} outline onPress={openCancellation} /> : null}
      {canCancel && !requested ? <Pressable accessibilityRole="button" style={styles.centerAction} onPress={openCancellation}>
          <Text style={ui.link}>{t('Cancel booking')}</Text>
        </Pressable> : null}
      {canGetHelp && status === 'confirmed' && !canReschedule ? <BookingButton label={t('Get help with this booking')} outline
        onPress={() => setSheet('help')} /> : null}
    </BookingFooter> : canGetHelp ? <BookingFooter>
      <BookingButton label={t('Get help with this booking')} outline onPress={() => setSheet('help')} />
    </BookingFooter> : completed && booking ? <BookingFooter>
      {canReview ? <BookingButton label={t('Leave a review')} onPress={() => setSheet('review')} />
        : booking.reviewed ? <View style={styles.reviewed}>
          <Ionicons name="checkmark-circle-outline" size={19} color={colors.blue} />
          <Text style={ui.label}>{t('Review submitted')}</Text>
        </View> : null}
      <BookingButton label={t('Report a problem')} outline onPress={() => setSheet('support')} />
    </BookingFooter> : closed ? <BookingFooter>
      {canBookAgain ? <BookingButton label={t('Book again')} onPress={bookAgain} /> : null}
      <BookingButton label={t('My bookings')} outline={canBookAgain} onPress={() => router.dismissTo('/(tabs)/bookings')} />
    </BookingFooter> : null}
    <BookingSheet title={sheet === 'cancel' ? requested ? t('Cancel request?') : t('Cancel booking?') : sheet === 'reschedule' ? t('Reschedule booking') : undefined}
      onClose={closeSheet} onDismiss={() => {
        if (openHelpAfterDismiss.current) {
          openHelpAfterDismiss.current = false
          setSheet('help')
        }
      }}
      footer={sheet === 'cancel' ? <View style={styles.sheetActions}>
        <BookingButton label={requested ? t('Keep request') : t('Keep booking')} disabled={saving} onPress={closeSheet} />
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: saving || !canCancel || (!local && !selectedReason) }}
          disabled={saving || !canCancel || (!local && !selectedReason)} style={styles.centerAction}
          onPress={() => void confirmCancellation()}>
          <Text style={[ui.link, saving || !canCancel || (!local && !selectedReason) ? ui.disabledText : styles.danger]}>
            {saving ? t('Cancelling…') : requested ? t('Cancel request') : t('Cancel booking')}
          </Text>
        </Pressable>
      </View> : sheet === 'reschedule' ? <View style={styles.sheetActions}>
        {selected ? <Text style={ui.label}>{dateLabel(selected.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {timeRange(selected.slot)}</Text> : null}
        <BookingButton label={saving ? t('Rescheduling…') : t('Confirm new time')}
          disabled={saving || !selected || !canReschedule || Boolean(timeError)} onPress={() => void confirmNewTime()} />
      </View> : undefined}>
      {sheet === 'cancel' && booking ? <>
        <Text style={ui.copy}>{t(requested ? 'This will cancel your request with {provider}.' : 'This will cancel your appointment with {provider}.', { provider: booking.provider })}</Text>
        {!local ? <>
          <Text style={ui.copy}>{t('A cancellation fee may apply. Any refund goes to your Helpy wallet.')}</Text>
          {reasonError ? <BookingButton label={t('Retry loading reasons')} outline onPress={() => {
            setReasonError(false)
            setReasonRetry(value => value + 1)
          }} /> : !reasons ? <ActivityIndicator accessibilityLabel={t('Loading cancellation reasons')} color={colors.blue} />
            : reasons.length ? <View accessibilityRole="radiogroup" accessibilityLabel={t('Cancellation reason')}>
              <Text style={ui.label}>{t('Reason for cancellation')}</Text>
              {reasons.map(reason => <Pressable key={reason.id} accessibilityRole="radio" accessibilityLabel={reason.label}
                accessibilityState={{ checked: selectedReason === reason.id, disabled: saving }}
                disabled={saving} style={styles.reason} onPress={() => setSelectedReason(reason.id)}>
                <Ionicons name={selectedReason === reason.id ? 'radio-button-on' : 'radio-button-off'} size={22} color={colors.blue} accessible={false} />
                <Text style={[ui.copy, styles.reasonLabel]}>{reason.label}</Text>
              </Pressable>)}
            </View> : <BookingButton label={t('Get help with this booking')} outline onPress={() => {
              openHelpAfterDismiss.current = true
              closeSheet()
            }} />}
        </> : null}
        {notice ? <Text accessibilityRole="alert" style={ui.copy}>{t(notice)}</Text> : null}
      </> : null}
      {sheet === 'reschedule' ? <>
        {notice ? <Text accessibilityRole="alert" style={ui.copy}>{t(notice)}</Text> : null}
        {booking?.branchName ? <View style={styles.branch}>
          <Ionicons name="location-outline" size={20} color={colors.blue} accessible={false} />
          <Text style={ui.label}>{booking.branchName}</Text>
        </View> : null}
        <TimePicker reschedule firstDate={startDate} date={newDate}
          slots={available ?? []} selected={selected?.slot ?? ''} loading={canReschedule && !available && !timeError}
          error={canReschedule ? timeError : 'This booking can no longer be rescheduled.'}
          onDate={day => {
            if (changing.current) return
            setNewDate(day)
            setSelected(undefined)
            setNotice('')
          }}
          onTime={slot => { if (!changing.current) setSelected(slot) }}
          retry={() => { if (!changing.current) { setSelected(undefined); setAvailabilityRevision(value => value + 1) } }} />
      </> : null}
    </BookingSheet>
    {booking && (sheet === 'support' || sheet === 'help' || completed && sheet === 'review') ? <BookingFeedbackSheet
      key={`${booking.id}-${sheet}`} mode={sheet} booking={booking} local={Boolean(local)} onClose={closeSheet}
      onReviewed={() => {
        if (local) return
        const reviewed = { ...booking, reviewed: true }
        setItem(reviewed)
        updateBookingFeedItem(reviewed, { afterWrite: true })
      }} /> : null}
  </SafeAreaView>
}

async function verifyBookingChange(write: () => Promise<unknown>, expected: HelpyBooking, matches: (booking: HelpyBooking) => boolean) {
  try {
    await write()
  } catch (cause) {
    const current = await getBookingDetails(expected.id).catch(() => undefined)
    if (current && matches(current)) return current
    throw cause
  }
  return (await getBookingDetails(expected.id).catch(() => undefined)) ?? expected
}

function changeError(cause: unknown) {
  return cause instanceof Error && cause.message !== 'Network request failed'
    ? cause.message : 'Couldn’t update the booking. Check your connection and try again.'
}

const styles = StyleSheet.create({
  blueInset: { backgroundColor: colors.blue },
  messageProvider: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md,
    borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider },
  messageIcon: { backgroundColor: colors.categoryTint, borderRadius: radius.md, width: 40, height: 40,
    alignItems: 'center', justifyContent: 'center' },
  messageUnread: { position: 'absolute', top: -2, end: -2, width: 12, height: 12,
    borderRadius: 6, backgroundColor: colors.unread, borderColor: colors.white, borderWidth: 2 },
  messageLabel: { flex: 1 },
  manageLinks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg },
  notice: { backgroundColor: colors.categoryTint, borderRadius: radius.md, padding: space.md, gap: space.xs },
  test: { backgroundColor: bookingColors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  center: { textAlign: 'center' },
  centerAction: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  danger: { color: '#a73a2c' },
  reason: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  reasonLabel: { flex: 1 },
  reviewed: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: space.xs, minHeight: 30 },
  sheetActions: { gap: space.sm },
  branch: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  unavailable: { alignItems: 'center', gap: space.md, paddingTop: space.xxl },
  loading: { gap: space.lg },
  skeleton: { backgroundColor: colors.skeleton, borderRadius: radius.xl },
})
