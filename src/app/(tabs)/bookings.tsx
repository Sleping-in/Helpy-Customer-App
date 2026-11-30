import { useAppLanguage } from '../../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Animated, Easing, FlatList, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useReducedMotion } from '../../components/auth/useReducedMotion'
import { BookingStatusBadge, bookingStatusStyles } from '../../components/booking/BookingStatus'
import { BookingButton, BookingHeader, BookingImage, bookingColors, ui } from '../../components/booking/BookingUI'
import { refreshBookingFeed } from '../../lib/booking'
import { bookingDateLabel, bookingStartsAt, bookingStartTimeLabel, bookingStatus, isPastBooking } from '../../lib/booking-status'
import { getBookings, type HelpyBooking } from '../../lib/helpy-api'
import { cardShadow, colors, radius, space } from '../../lib/theme'
import { useBookingRecords, useRefreshBookingsOnFocus } from '../../lib/use-booking-records'

function BookingCard({ booking, thumbnailSize }: { booking: HelpyBooking; thumbnailSize: number }) {
  const { t } = useAppLanguage()
  const date = bookingDateLabel(booking, true)
  const time = bookingStartTimeLabel(booking)
  const appointment = [date, time].filter(Boolean)
  const when = appointment.join(' · ')
  const hasMore = booking.services.length - 1
  const title = hasMore > 0 ? `${booking.service} + ${hasMore} more` : booking.service
  const status = bookingStatus(booking)
  const statusLabel = status === 'other' ? booking.status : bookingStatusStyles[status].label
  const spokenTime = status === 'requested' && when ? `Requested time ${when}` : when
  return <Pressable accessibilityRole="button" accessibilityLabel={[title, booking.provider, statusLabel, spokenTime].filter(Boolean).join(', ')}
      accessibilityHint={t('Opens booking details')}
      onPress={() => router.push({ pathname: '/booking-detail', params: { id: booking.id } })}
      style={({ pressed }) => [styles.card, pressed && ui.pressed]}>
      {thumbnailSize > 0 ? <BookingImage uri={booking.image}
        style={[styles.thumbnail, { width: thumbnailSize, height: thumbnailSize }]} placeholder /> : null}
      <View style={styles.copy}>
        <Text style={styles.service}>{title}</Text>
        <Text style={styles.provider}>{booking.provider}</Text>
        {when ? <Text style={styles.appointment}>{thumbnailSize > 0 ? when : appointment.join('\n')}</Text> : null}
        <BookingStatusBadge booking={booking} />
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.muted} accessible={false} />
  </Pressable>
}

function LoadingBookings({ thumbnailSize }: { thumbnailSize: number }) {
  const { t } = useAppLanguage()
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={t('Loading bookings')} style={styles.list}>
    {[0, 1].map(index => <View key={index} style={styles.card}>
      {thumbnailSize > 0 ? <View style={[styles.skeleton, styles.thumbnail, { width: thumbnailSize, height: thumbnailSize }]} /> : null}
      <View style={styles.copy}>
        <View style={[styles.skeleton, styles.titleLine]} />
        <View style={[styles.skeleton, styles.providerLine]} />
        <View style={[styles.skeleton, styles.timeLine]} />
        <View style={styles.badgeLine}>
          <View style={[styles.skeleton, styles.badgeDot]} />
          <View style={[styles.skeleton, styles.badgeText]} />
        </View>
      </View>
    </View>)}
  </View>
}

export default function BookingsScreen() {
  const { t, direction, rtl, language } = useAppLanguage()
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
  const [tabWidth, setTabWidth] = useState(0)
  const [tabPosition] = useState(() => new Animated.Value(0))
  const [refreshing, setRefreshing] = useState(false)
  const reduceMotion = useReducedMotion()
  const { width, fontScale } = useWindowDimensions()
  const thumbnailSize = fontScale >= 1.65 ? 0 : width < 360 || fontScale > 1.25 ? 64 : 88
  const { bookings, items, loading, error } = useBookingRecords()
  useRefreshBookingsOnFocus()
  const past = tab === 'past'
  const visible = bookings.filter(booking => isPastBooking(booking) === past).sort((a, b) => {
    const first = bookingStartsAt(a)
    const second = bookingStartsAt(b)
    if (first !== undefined && second !== undefined) return past ? second - first : first - second
    return Number(first === undefined) - Number(second === undefined)
  })
  const coldLoad = loading && !items && !bookings.length
  const fullError = Boolean(error && !visible.length)
  const centered = !coldLoad && !visible.length

  useEffect(() => {
    const next = past ? tabWidth * (rtl ? -1 : 1) : 0
    if (reduceMotion) {
      tabPosition.setValue(next)
      return
    }
    const animation = Animated.timing(tabPosition, { toValue: next, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true })
    animation.start()
    return () => animation.stop()
  }, [past, reduceMotion, rtl, tabPosition, tabWidth])

  async function refresh() {
    setRefreshing(true)
    await refreshBookingFeed(() => getBookings(language), language)
    setRefreshing(false)
  }

  return <SafeAreaView style={[styles.screen, { direction }]} edges={['left', 'right']}>
    <BookingHeader title={t('My bookings')} back={false}>
      <View accessibilityRole="tablist" style={styles.tabs}
        onLayout={event => setTabWidth(Math.max(0, (event.nativeEvent.layout.width - 8) / 2))}>
        {tabWidth > 0 ? <Animated.View pointerEvents="none"
          style={[styles.indicator, { width: tabWidth, transform: [{ translateX: tabPosition }] }]} /> : null}
        {(['upcoming', 'past'] as const).map(value => <Pressable key={value} accessibilityRole="tab"
          accessibilityState={{ selected: value === tab }} onPress={() => setTab(value)} style={styles.tab}>
          <Text style={[styles.tabLabel, value === tab && styles.selectedLabel]}>{value === 'upcoming' ? t('Upcoming') : t('Past')}</Text>
        </Pressable>)}
      </View>
    </BookingHeader>
    <FlatList key={tab} data={visible} keyExtractor={item => item.id}
      renderItem={({ item }) => <BookingCard booking={item} thumbnailSize={thumbnailSize} />}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      contentContainerStyle={[styles.content, centered && styles.centered]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.blue} />}
      ListHeaderComponent={error && visible.length ? <Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.retryBanner}>
          <Text style={ui.copy}>{t('Couldn’t refresh bookings')}</Text><Text style={ui.link}>{t('Try again')}</Text>
        </Pressable> : null}
      ListEmptyComponent={coldLoad ? <LoadingBookings thumbnailSize={thumbnailSize} /> : <View style={styles.state}>
        <View style={styles.stateIcon}>
          <Ionicons name={fullError ? 'cloud-offline-outline' : 'calendar-outline'} size={29} color={colors.blue} accessible={false} />
        </View>
        <Text accessibilityRole={fullError ? 'alert' : 'header'} style={styles.stateTitle}>
          {fullError ? t('Couldn’t load bookings') : past ? t('No past bookings') : t('No upcoming bookings')}
        </Text>
        {fullError ? <>
          <Text style={styles.stateText}>{error}</Text>
          <BookingButton label={t('Try again')} onPress={() => void refresh()} />
        </> : !past ? <BookingButton label={t('Browse services')} onPress={() => router.navigate('/(tabs)/services')} outline /> : null}
      </View>}
    />
  </SafeAreaView>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8f9fc' },
  tabs: { flexDirection: 'row', backgroundColor: '#004ecb', borderRadius: radius.circle, padding: 4 },
  indicator: { position: 'absolute', top: 4, bottom: 4, start: 4, borderRadius: radius.circle, backgroundColor: colors.white },
  tab: { flex: 1, minHeight: 44, paddingHorizontal: space.xs, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { color: colors.white, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  selectedLabel: { color: colors.blue },
  content: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.xxl, flexGrow: 1 },
  list: { gap: space.md },
  separator: { height: space.md },
  card: { ...cardShadow, flexDirection: 'row', gap: space.md, alignItems: 'center', padding: space.md, minHeight: 130,
    borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider, backgroundColor: colors.white },
  thumbnail: { borderRadius: radius.md },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  service: { color: colors.ink, fontWeight: '800', fontSize: 17 },
  provider: { color: bookingColors.copy, fontSize: 14 },
  appointment: { color: colors.ink, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 2, marginBottom: 3 },
  skeleton: { backgroundColor: '#dfe3eb', borderRadius: radius.sm },
  titleLine: { width: '86%', height: 16 },
  providerLine: { width: '52%', height: 12 },
  timeLine: { width: '73%', height: 15, marginTop: 2, marginBottom: 3 },
  badgeLine: { width: '63%', height: 26, borderRadius: radius.circle, backgroundColor: '#eff1f5',
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: space.sm },
  badgeDot: { width: 14, height: 14, borderRadius: radius.circle },
  badgeText: { flex: 1, height: 10 },
  centered: { justifyContent: 'center', paddingBottom: space.xxxl },
  state: { gap: space.md, alignSelf: 'center', width: '100%', maxWidth: 290, paddingHorizontal: space.lg },
  stateIcon: { width: 60, height: 60, alignSelf: 'center', borderRadius: 20, backgroundColor: colors.categoryTint, alignItems: 'center', justifyContent: 'center' },
  stateTitle: { ...ui.title, textAlign: 'center', fontSize: 21 },
  stateText: { ...ui.copy, textAlign: 'center' },
  retryBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap',
    gap: space.sm, padding: space.md, marginBottom: space.md, borderRadius: radius.lg, backgroundColor: colors.categoryTint },
})
