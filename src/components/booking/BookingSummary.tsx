import { useAppLanguage } from '../../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { money } from '../../lib/booking'
import { bookingDateLabel, bookingStatus, bookingTimeLabel } from '../../lib/booking-status'
import type { HelpyBooking } from '../../lib/helpy-api'
import { colors, radius, space } from '../../lib/theme'
import { BookingImage, bookingColors, ui } from './BookingUI'

export function BookingSummary({ booking, digital = false, showAddress = true, tracking }: {
  booking: HelpyBooking; digital?: boolean; showAddress?: boolean; tracking?: ReactNode
}) {
  const { t } = useAppLanguage()
  const status = bookingStatus(booking)
  const isRequest = status === 'requested' || status === 'declined' || status === 'expired'
  const date = bookingDateLabel(booking)
  const time = bookingTimeLabel(booking)
  const address = booking.address || (typeof booking.raw.location === 'string' ? booking.raw.location : '')
  const physicalAddress = !digital && address !== booking.provider ? address : ''
  return <View style={styles.summary}>
    {tracking ? <View style={styles.trackedService}>
      <Text accessibilityRole="header" style={ui.title}>{booking.service}</Text>
      {booking.provider ? <Text style={ui.copy}>{booking.provider}</Text> : null}
    </View> : null}
    {date || time ? <View style={styles.row}>
      <View style={styles.tile}><Ionicons name="calendar-outline" size={25} color={colors.blue} accessible={false} /></View>
      <View style={styles.grow}>
        {isRequest || status === 'cancelled' ? <Text style={styles.hint}>{isRequest ? t('Requested time') : t('Original appointment')}</Text> : null}
        {date ? <Text style={ui.label}>{date}</Text> : null}
        {time ? <Text style={styles.time}>{time}</Text> : null}
      </View>
    </View> : null}
    {showAddress && ((!tracking && booking.provider) || physicalAddress) ? <View style={styles.row}>
      <View style={styles.tile}><Ionicons name={digital ? 'business-outline' : 'location-outline'} size={25} color={colors.ink} accessible={false} /></View>
      <View style={styles.grow}>
        {!tracking && booking.provider ? <Text style={ui.label}>{booking.provider}</Text> : null}
        {physicalAddress ? <Text style={ui.copy}>{physicalAddress}</Text> : null}
      </View>
    </View> : null}
    {tracking}
    {booking.services.length > 0 ? <View style={styles.services}>
      <Text accessibilityRole="header" style={ui.label}>{booking.services.length === 1 ? t('Service') : t('Services')}</Text>
      {booking.services.map((service, index) => <View key={`${service.serviceVendorMapId}-${index}`} style={styles.row}>
        <BookingImage uri={service.image} style={styles.image} placeholder />
        <View style={styles.grow}>
          <Text style={ui.label}>{service.name}{(service.quantity ?? 0) > 1 ? ` ×${service.quantity}` : ''}</Text>
          {typeof service.price === 'number' ? <Text style={ui.copy}>{money(service.price)}</Text> : null}
        </View>
      </View>)}
      {booking.price > 0 ? <>
        <View style={ui.rule} />
        <View style={styles.total}><Text style={ui.label}>{isRequest ? t('Quoted total') : t('Total')}</Text><Text style={ui.label}>{money(booking.price)}</Text></View>
      </> : null}
    </View> : null}
  </View>
}

const styles = StyleSheet.create({
  summary: { gap: space.lg },
  trackedService: { gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grow: { flex: 1, minWidth: 0 },
  tile: { borderRadius: radius.lg, backgroundColor: colors.categoryTint, width: 50, height: 50, alignItems: 'center', justifyContent: 'center' },
  hint: { ...ui.copy, fontSize: 13, lineHeight: 18, marginBottom: 2 },
  time: { color: colors.ink, fontSize: 23, fontWeight: '800', letterSpacing: -0.35, fontVariant: ['tabular-nums'] },
  services: { padding: space.md, gap: space.md, borderRadius: radius.xl, backgroundColor: bookingColors.surface },
  total: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  image: { width: 72, height: 62, borderRadius: radius.md },
})
