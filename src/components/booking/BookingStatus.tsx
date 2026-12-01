import { Ionicons } from '@expo/vector-icons'
import { useEffect, useState, type ComponentProps } from 'react'
import { Animated, Easing, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useAppLanguage } from '../../lib/app-language'
import { bookingLabels } from '../../lib/booking'
import { bookingStatus, type BookingStatus } from '../../lib/booking-status'
import type { BookingTracking } from '../../lib/booking-tracking'
import type { HelpyBooking } from '../../lib/helpy-api'
import { colors, radius, space } from '../../lib/theme'
import { useReducedMotion } from '../auth/useReducedMotion'

type BookingStatusStyle = {
  title: string
  label: string
  icon: ComponentProps<typeof Ionicons>['name']
  fill: string
  ink: string
  art?: number
}

const blue = { fill: '#e7f1ff', ink: '#0758d8' }
const grey = { fill: '#edf0f5', ink: '#4b5872' }
export const bookingStatusStyles: Record<BookingStatus, BookingStatusStyle> = {
  confirmed: { title: bookingLabels.confirmed, label: 'Confirmed', icon: 'checkmark-circle-outline', ...blue, art: require('../../../assets/helpy/booking/confirmed.png') },
  requested: { title: bookingLabels.requested, label: 'Awaiting response', icon: 'time-outline', fill: '#fff1db', ink: '#854303', art: require('../../../assets/helpy/booking/awaiting-response.png') },
  completed: { title: bookingLabels.completed, label: 'Completed', icon: 'checkmark-done-outline', fill: '#e5f4ec', ink: '#126346', art: require('../../../assets/helpy/booking/completed.png') },
  cancelled: { title: bookingLabels.cancelled, label: 'Cancelled', icon: 'remove-circle-outline', fill: '#e7edf8', ink: '#3c537c', art: require('../../../assets/helpy/booking/cancelled.png') },
  declined: { title: bookingLabels.declined, label: 'Declined', icon: 'close-circle-outline', fill: '#f8eaf0', ink: '#8a3e59', art: require('../../../assets/helpy/booking/declined.png') },
  expired: { title: bookingLabels.expired, label: 'Expired', icon: 'hourglass-outline', ...grey, art: require('../../../assets/helpy/booking/expired.png') },
  'in-progress': { title: 'Booking in progress', label: 'In progress', icon: 'time-outline', ...blue },
  'awaiting-payment': { title: 'Awaiting payment', label: 'Awaiting payment', icon: 'card-outline', ...grey },
  'payment-failed': { title: 'Payment unsuccessful', label: 'Payment unsuccessful', icon: 'alert-circle-outline', fill: '#f8eaf0', ink: '#8a3e59' },
  other: { title: 'Booking', label: 'Booking', icon: 'calendar-outline', ...grey },
}

export function BookingStatusBadge({ booking }: { booking: HelpyBooking }) {
  const { t } = useAppLanguage()
  const status = bookingStatus(booking)
  const style = bookingStatusStyles[status]
  return <View style={[styles.badge, { backgroundColor: style.fill }]}>
    <Ionicons name={style.icon} size={15} color={style.ink} accessible={false} />
    <Text style={[styles.badgeLabel, { color: style.ink }]}>{t(status === 'other' ? booking.status : style.label)}</Text>
  </View>
}

function trackingStatus(tracking: BookingTracking | undefined): BookingStatusStyle | undefined {
  if (!tracking?.active) return
  function appearance(title: string, icon: BookingStatusStyle['icon'], art?: number) {
    return { title, label: title, icon, art, ...blue }
  }
  if (tracking.booking_type_id === 1 && tracking.booking_status === 0 && (tracking.departed_at || tracking.arrived_at)) {
    return appearance(tracking.arrived_at ? 'Checked in' : 'Heading to the branch', 'location-outline',
      require('../../../assets/helpy/booking/tracking-branch.png'))
  }
  if (tracking.booking_type_id === 3 && tracking.booking_status === 0 && tracking.departed_at) {
    return appearance(tracking.arrived_at ? 'Provider arrived' : 'Provider on the way', 'car-outline',
      require('../../../assets/helpy/booking/tracking-doorstep.png'))
  }
  if (tracking.meeting_scheduled) {
    return appearance(tracking.meeting_url ? 'Your session is ready' : 'Online session scheduled', 'videocam-outline',
      require('../../../assets/helpy/booking/tracking-session.png'))
  }
  if (tracking.delivery?.review_status === 'changes_requested') {
    return appearance('Changes requested', 'time-outline', bookingStatusStyles.requested.art)
  }
  if (tracking.delivery) {
    return appearance(tracking.delivery.review_status === 'accepted' ? 'Delivery accepted' : 'Ready for review', 'document-text-outline',
      require('../../../assets/helpy/booking/tracking-delivery.png'))
  }
}

export function BookingStatusHero({ booking, tracking }: { booking: HelpyBooking; tracking?: BookingTracking }) {
  const { t } = useAppLanguage()
  const status = bookingStatus(booking)
  const trackingAppearance = trackingStatus(tracking)
  const style = trackingAppearance ?? bookingStatusStyles[status]
  const { width, fontScale } = useWindowDimensions()
  const textWidth = 152 * Math.max(1, fontScale)
  const artSize = Math.min(222, width * 0.53, width - textWidth - space.xl)
  const art = artSize >= 88 ? style.art : undefined
  const reduceMotion = useReducedMotion()
  const [statusOffset] = useState(() => new Animated.Value(0))

  useEffect(() => {
    if (reduceMotion) {
      statusOffset.setValue(0)
      return
    }
    statusOffset.setValue(9)
    const entrance = Animated.timing(statusOffset, {
      toValue: 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    })
    entrance.start()
    return () => entrance.stop()
  }, [art, reduceMotion, statusOffset, style.title])

  return <View style={styles.hero}>
    <View pointerEvents="none" style={styles.wave} />
    <Animated.View style={[styles.heroCopy, {
      transform: [{ translateY: statusOffset.interpolate({ inputRange: [0, 9], outputRange: [0, 4] }) }],
    }]}>
      <View style={styles.icon}>
        <Ionicons name={status === 'confirmed' && !trackingAppearance ? 'checkmark' : style.icon} size={28}
          color={status === 'requested' ? colors.blue : style.ink} accessible={false} />
      </View>
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>
        {t(status === 'other' && !trackingAppearance ? booking.status : style.title)}
      </Text>
    </Animated.View>
    {art ? <Animated.View pointerEvents="none"
      style={[styles.art, { width: artSize, transform: [{ translateY: statusOffset }] }]}>
      <Image accessible={false} source={art} resizeMode="contain"
        style={[styles.image, { width: artSize, height: artSize }]} />
    </Animated.View> : null}
  </View>
}

export function BookingStatusSkeleton() {
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.hero}>
    <View style={styles.heroCopy}>
      <View style={[styles.icon, styles.placeholder]} />
      <View style={[styles.line, styles.placeholder]} />
      <View style={[styles.line, styles.shortLine, styles.placeholder]} />
    </View>
  </View>
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, paddingHorizontal: space.sm, paddingVertical: 5, borderRadius: radius.circle, maxWidth: '100%' },
  badgeLabel: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  hero: { minHeight: 202, backgroundColor: colors.blue, borderBottomStartRadius: radius.sheet, borderBottomEndRadius: radius.sheet,
    flexDirection: 'row', alignItems: 'stretch', overflow: 'hidden' },
  wave: { position: 'absolute', end: -110, top: 42, width: '115%', height: 285, borderRadius: 220,
    backgroundColor: 'rgba(0,42,154,0.20)', transform: [{ rotate: '-25deg' }] },
  heroCopy: { flex: 1, minWidth: 0, paddingVertical: space.xl, paddingStart: space.xl, paddingEnd: space.xs, justifyContent: 'center', gap: space.md },
  icon: { width: 46, height: 46, borderRadius: radius.circle, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  line: { width: 144, height: 25, borderRadius: radius.sm },
  shortLine: { width: 104 },
  placeholder: { backgroundColor: 'rgba(255,255,255,0.23)' },
  title: { fontSize: 31, color: colors.white, fontWeight: '800', letterSpacing: -0.65 },
  art: { justifyContent: 'flex-end', alignSelf: 'stretch' },
  image: { marginBottom: -2 },
})
