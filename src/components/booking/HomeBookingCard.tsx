import { useAppLanguage } from '../../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { bookingBannerSchedule, bookingStatus } from '../../lib/booking-status'
import type { HelpyBooking } from '../../lib/helpy-api'
import { colors, radius, space } from '../../lib/theme'
import { bookingStatusStyles } from './BookingStatus'

export function HomeBookingCard({ booking }: { booking: HelpyBooking }) {
  const { t, rtl } = useAppLanguage()
  const status = bookingStatus(booking)
  const appearance = bookingStatusStyles[status]
  const appointment = bookingBannerSchedule(booking)
  const { width, fontScale } = useWindowDimensions()
  const artWidth = Math.min(154, width * 0.39)
  const art = fontScale < 1.45 ? appearance.art : undefined
  return <Pressable accessibilityRole="button" accessibilityLabel={[t(appearance.title), booking.provider, appointment].filter(Boolean).join(', ')}
    accessibilityHint={t('Opens booking details')}
    onPress={() => router.push({ pathname: '/booking-detail', params: { id: booking.id } })}
    style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
    <View style={styles.wave} pointerEvents="none" />
    <View style={styles.copy}>
      <Image style={styles.mark} accessible={false} source={require('../../../assets/helpy/splash-mark.png')}
        resizeMode="contain" resizeMethod="scale" />
      <Text style={styles.title}>{t(appearance.title)}</Text>
      <Text style={styles.provider}>{booking.provider}</Text>
      {appointment ? <Text style={styles.when}>{appointment}</Text> : null}
    </View>
    {art ? <View pointerEvents="none" style={[styles.artSlot, { width: artWidth - space.md }]}>
      <Image accessible={false} source={art} resizeMode="contain"
        style={[styles.art, { width: artWidth, height: artWidth }]} />
    </View> : null}
    <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} accessible={false} color={colors.white} size={19} />
  </Pressable>
}

const styles = StyleSheet.create({
  card: { minHeight: 121, marginTop: space.sm, flexDirection: 'row', overflow: 'hidden',
    alignItems: 'center', backgroundColor: colors.blue, paddingEnd: space.md, borderRadius: radius.xl },
  wave: { position: 'absolute', end: -50, top: -26, width: '58%', height: 194, borderRadius: 140,
    backgroundColor: 'rgba(0,43,175,0.26)', transform: [{ rotate: '-30deg' }] },
  copy: { flex: 1, minWidth: 0, paddingVertical: space.md, paddingStart: space.lg, gap: 3 },
  mark: { width: 31, height: 19, tintColor: colors.white, marginBottom: 3 },
  title: { color: colors.white, fontWeight: '800', fontSize: 18 },
  provider: { color: colors.white, fontSize: 14, fontWeight: '600' },
  when: { color: colors.white, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  artSlot: { alignSelf: 'stretch' },
  art: { position: 'absolute', end: -space.xs, bottom: -30 },
  pressed: { opacity: 0.84 },
})
