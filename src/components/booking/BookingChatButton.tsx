import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAppLanguage } from '../../lib/app-language'
import { useBookingChats } from '../../lib/booking-chat'
import { bookingNumber } from '../../lib/booking'
import { chatMessageTime } from '../../lib/chat'
import type { HelpyBooking } from '../../lib/helpy-api'
import { cardShadow, colors, radius, space, touch } from '../../lib/theme'
import { BookingSheet } from './BookingSheet'

export function openBookingChat(booking: Pick<HelpyBooking, 'id'>) {
  router.push({ pathname: '/messages', params: { bookingId: booking.id } })
}

export function FloatingBookingChat({ cartVisible, tabBarHeight }: { cartVisible: boolean; tabBarHeight?: number }) {
  const { bottom } = useSafeAreaInsets()
  const { t, language, rtl } = useAppLanguage()
  const { unread } = useBookingChats()
  const [open, setOpen] = useState(false)
  const next = useRef<Pick<HelpyBooking, 'id'>>(undefined)
  const target = unread[0]?.booking
  const count = unread.length
  const bottomOffset = tabBarHeight === undefined ? Math.max(bottom + 52, 66) : tabBarHeight + space.sm
  return <>
    {target && tabBarHeight !== 0 ? <Pressable accessibilityRole="button" accessibilityLabel={t('Open unread messages, {count} {conversations}', {
      count: bookingNumber(count), conversations: t(count === 1 ? 'conversation' : 'conversations'),
    })} onPress={() => { if (count === 1) openBookingChat(target); else setOpen(true) }} style={({ pressed }) => [
      styles.floating, { bottom: bottomOffset + (cartVisible ? 60 : 0) }, pressed && styles.pressed,
    ]}>
      <Ionicons name="chatbubble-ellipses-outline" color={colors.white} size={25} accessible={false} />
      <View style={[styles.dot, count > 1 && styles.count]}>
        {count > 1 ? <Text style={styles.number}>{count > 9 ? `${bookingNumber(9)}+` : bookingNumber(count)}</Text> : null}
      </View>
    </Pressable> : null}
    <BookingSheet title={open ? t('Unread messages') : undefined} onClose={() => setOpen(false)} onDismiss={() => {
      const booking = next.current
      next.current = undefined
      if (booking) openBookingChat(booking)
    }}>
      {unread.map(({ booking, message }) => <Pressable key={booking.id} accessibilityRole="button"
        accessibilityLabel={t('Message {provider}', { provider: booking.provider })}
        onPress={() => { next.current = booking; setOpen(false) }}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={styles.rowIcon}><Ionicons name="chatbubble-outline" size={21} color={colors.blue} accessible={false} /></View>
        <View style={styles.copy}>
          <Text numberOfLines={1} style={styles.name}>{booking.provider}</Text>
          <Text numberOfLines={1} style={styles.detail}>{t('Booking {reference} · {service}', { reference: booking.reference, service: booking.service })}</Text>
          {booking.scheduledAt ? <Text style={styles.detail}>{chatMessageTime(booking.scheduledAt, language)}</Text> : null}
          <Text numberOfLines={1} style={styles.snippet}>{message.attachment?.name
            || (message.type === 'image' ? t('Photo attachment') : message.body)}</Text>
          <Text style={styles.detail}>{chatMessageTime(message.sent, language)}</Text>
        </View>
        <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={17} color={colors.muted} accessible={false} />
      </Pressable>)}
      {count === 0 ? <Text style={styles.detail}>{t('No unread messages')}</Text> : null}
    </BookingSheet>
  </>
}

const styles = StyleSheet.create({
  floating: { ...cardShadow, width: 54, height: 54, minWidth: touch.min, minHeight: touch.min,
    borderRadius: 27, borderWidth: 2, borderColor: colors.white, backgroundColor: colors.blue,
    shadowColor: colors.blue, shadowOpacity: 0.24, alignItems: 'center', justifyContent: 'center',
    position: 'absolute', right: space.lg, zIndex: 5 },
  dot: { position: 'absolute', top: -2, end: -1, backgroundColor: colors.unread, borderWidth: 1.5,
    borderColor: colors.white, borderRadius: 9, minWidth: 11, height: 11, alignItems: 'center', justifyContent: 'center' },
  count: { minWidth: 18, height: 18, paddingHorizontal: 2 },
  number: { color: colors.white, fontSize: 10, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md,
    backgroundColor: colors.imageFallback, borderRadius: radius.lg, minHeight: touch.min },
  rowIcon: { height: 40, width: 40, borderRadius: radius.md, backgroundColor: colors.white,
    alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 3, minWidth: 0 },
  name: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  detail: { color: colors.muted, fontSize: 12 },
  snippet: { color: colors.ink, fontSize: 13 },
  pressed: { opacity: 0.78 },
})
