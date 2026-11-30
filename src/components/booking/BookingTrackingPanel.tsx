import { Ionicons } from '@expo/vector-icons'
import { useState, type ComponentProps } from 'react'
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useAppLanguage } from '../../lib/app-language'
import { directionsLink, locationPin, trackingDeliveryLink, type BookingTracking } from '../../lib/booking-tracking'
import { loadInAppBrowser } from '../../lib/in-app-browser'
import { colors, radius, space } from '../../lib/theme'
import BookingTrackingMap from './BookingTrackingMap'
import { bookingColors, ui } from './BookingUI'

type Icon = ComponentProps<typeof Ionicons>['name']
type Step = { label: string; at?: string | null }

export async function openTrackingLink(url: string) {
  const target = new URL(url)
  if (target.protocol !== 'https:' && !(target.protocol === 'http:' && __DEV__)) {
    throw new Error('The link is unavailable.')
  }
  const browser = Platform.OS === 'web' ? undefined : await loadInAppBrowser()
  if (browser) await browser.openBrowserAsync(url)
  else await Linking.openURL(url)
}

function TrackingTimeline({ tracking }: { tracking: BookingTracking }) {
  const { t, language } = useAppLanguage()
  const physical = tracking.booking_type_id !== 2
  const delivery = tracking.delivery
  const completed = tracking.booking_status === 2
  const steps: Step[] = [{ label: 'Confirmed' }]
  let current = 0

  if (physical) {
    const branch = tracking.booking_type_id === 1
    const upcoming = tracking.booking_status === 0
    if (tracking.departed_at || (upcoming && !tracking.arrived_at)) {
      steps.push({ label: branch ? 'On my way' : 'Provider on the way', at: tracking.departed_at })
      if (tracking.departed_at) current = steps.length - 1
    }
    if (tracking.arrived_at || upcoming) {
      steps.push({ label: branch ? 'Checked in' : 'Provider arrived', at: tracking.arrived_at })
      if (tracking.arrived_at) current = steps.length - 1
    }
    if (tracking.booking_status === 1 || completed) {
      steps.push({ label: 'In progress', at: tracking.started_at })
      current = steps.length - 1
    }
  } else if (tracking.meeting_scheduled) {
    steps.push({ label: tracking.started_at ? 'Session started' : 'Ready to join', at: tracking.started_at })
    if (tracking.meeting_url) current = 1
  } else {
    steps.push({ label: 'In progress', at: tracking.started_at })
    if (tracking.booking_status === 1 || completed) current = 1
    if (delivery) {
      steps.push({ label: 'Ready for review', at: delivery.sent_at })
      current = 2
      if (delivery.review_status !== 'pending') {
        steps.push({ label: delivery.review_status === 'accepted' ? 'Delivery accepted' : 'Changes requested', at: delivery.reviewed_at })
        current = 3
      }
    }
  }
  steps.push({ label: 'Completed', at: tracking.completed_at })
  if (completed) current = steps.length - 1

  const time = new Intl.DateTimeFormat(language === 'ar' ? 'ar-QA' : 'en-QA', {
    timeZone: 'Asia/Qatar', hour: 'numeric', minute: '2-digit',
  })
  return <View style={styles.timeline}>
    {steps.map((step, index) => <View key={step.label} style={[styles.step, index === current && styles.currentStep]}>
      <View style={styles.stepMark}>
        {index < steps.length - 1 ? <View style={[styles.connector, index < current && styles.passedConnector]} /> : null}
        <Ionicons name={index < current ? 'checkmark-circle' : index === current ? 'radio-button-on' : 'ellipse-outline'}
          size={20} color={index <= current ? colors.blue : colors.muted} style={styles.stepIcon} accessible={false} />
      </View>
      <Text style={[styles.stepLabel, index > current && styles.futureStep]}>{t(step.label)}</Text>
      {step.at ? <Text style={styles.stepTime}>{time.format(new Date(step.at))}</Text> : null}
    </View>)}
  </View>
}

function TrackingIcon({ name }: { name: Icon }) {
  return <View style={styles.icon}>
    <Ionicons name={name} size={22} color={colors.blue} accessible={false} />
  </View>
}

export function BookingTrackingPanel({ tracking, stale = false }: { tracking: BookingTracking; stale?: boolean }) {
  const { t, language } = useAppLanguage()
  const [opening, setOpening] = useState(false)
  const [openError, setOpenError] = useState(false)
  const branch = tracking.booking_type_id === 1
  const doorstep = tracking.booking_type_id === 3
  const destination = tracking.destination
  const position = stale ? null : tracking.position
  const delivery = tracking.delivery
  const directions = branch && destination ? directionsLink(destination) : undefined
  const enRoute = tracking.active && tracking.booking_status === 0 && tracking.departed_at && !tracking.arrived_at

  async function open(url: () => Promise<string> | string) {
    if (opening) return
    setOpening(true)
    setOpenError(false)
    try { await openTrackingLink(await url()) }
    catch { setOpenError(true) }
    finally { setOpening(false) }
  }

  return <View style={styles.panel}>
    {destination && (destination.name || destination.address || locationPin(destination) || position) ? <View style={styles.destination}>
      <BookingTrackingMap destination={locationPin(destination)} provider={position ?? undefined}
        destinationLabel={t(branch ? 'Branch' : 'Your address')} providerLabel={t('Provider')} />
      <View style={styles.cardRow}>
        <TrackingIcon name={branch ? 'location-outline' : 'home-outline'} />
        <View style={styles.grow}>
          <Text style={ui.label}>{destination.name || t(branch ? 'Branch' : 'Your address')}</Text>
          {destination.address && destination.address !== destination.name ? <Text style={ui.copy}>{destination.address}</Text> : null}
        </View>
        {directions ? <Pressable accessibilityRole="button" disabled={opening} onPress={() => void open(() => directions)} style={styles.smallButton}>
          <Ionicons name="navigate-outline" color={colors.blue} size={16} accessible={false} />
          <Text style={ui.link}>{t('Directions')}</Text>
        </Pressable> : null}
      </View>
    </View> : null}
    {enRoute && (doorstep || tracking.eta_minutes != null) ? <View style={[styles.cardRow, styles.infoCard]}>
      <TrackingIcon name={doorstep ? 'car-outline' : 'time-outline'} />
      <View style={styles.grow}>
        <Text style={ui.label}>{tracking.eta_minutes != null
          ? t('About {minutes} min away', { minutes: tracking.eta_minutes })
          : t('Provider on the way')}</Text>
        {doorstep ? <Text style={ui.copy}>{position && tracking.position_at
          ? t('Location updated at {time}', { time: new Intl.DateTimeFormat(language, {
            timeZone: 'Asia/Qatar', hour: 'numeric', minute: '2-digit',
          }).format(new Date(tracking.position_at)) })
          : t(tracking.sharing_location && !stale ? 'Waiting for a location update' : 'Live location unavailable')}</Text> : null}
      </View>
    </View> : null}
    {delivery ? <View style={[styles.cardRow, styles.infoCard]}>
      <TrackingIcon name="document-text-outline" />
      <View style={styles.grow}>
        <Text style={ui.label}>{delivery.name}</Text>
        <Text style={ui.copy}>{t('PDF · {size}', { size: (delivery.size / (1024 * 1024)) >= 1
          ? `${(delivery.size / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.max(1, Math.round(delivery.size / 1024))} KB` })}</Text>
        {delivery.review_note ? <Text style={ui.copy}>{delivery.review_note}</Text> : null}
      </View>
      <Pressable accessibilityRole="button" disabled={opening} style={styles.smallButton}
        onPress={() => void open(async () => (await trackingDeliveryLink(tracking.booking_id)).url)}>
        <Text style={ui.link}>{t('Open file')}</Text>
      </Pressable>
    </View> : null}
    {tracking.meeting_scheduled && tracking.active ? <View style={[styles.cardRow, styles.infoCard]}>
      <TrackingIcon name="videocam-outline" />
      <View style={styles.grow}>
        <Text style={ui.label}>{t('Online session')}</Text>
        <Text style={ui.copy}>{t(tracking.meeting_url ? 'Your meeting link is available' : 'Join at your appointment time')}</Text>
      </View>
    </View> : null}
    <TrackingTimeline tracking={tracking} />
    {openError ? <Text accessibilityRole="alert" style={ui.copy}>{t('Couldn’t open the link. Try again.')}</Text> : null}
    {stale && tracking.active ? <Text accessibilityRole="alert" style={ui.copy}>{t('Couldn’t refresh tracking. Reconnecting…')}</Text> : null}
  </View>
}

const styles = StyleSheet.create({
  panel: { gap: space.md },
  destination: { borderRadius: radius.xl, backgroundColor: bookingColors.surface, overflow: 'hidden' },
  cardRow: { flexDirection: 'row', alignItems: 'center', padding: space.md, gap: space.sm, flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 105 },
  infoCard: { borderRadius: radius.xl, backgroundColor: bookingColors.surface },
  icon: { width: 42, height: 42, borderRadius: radius.md, backgroundColor: colors.categoryTint, justifyContent: 'center', alignItems: 'center' },
  smallButton: { minHeight: 44, paddingHorizontal: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.xs,
    borderRadius: radius.pill, backgroundColor: colors.categoryTint },
  timeline: { paddingVertical: space.xs },
  step: { minHeight: 36, paddingEnd: space.sm, gap: space.sm, flexDirection: 'row', alignItems: 'center', borderRadius: radius.md },
  currentStep: { backgroundColor: colors.categoryTint },
  stepMark: { alignSelf: 'stretch', width: 34, alignItems: 'center', justifyContent: 'center' },
  connector: { position: 'absolute', top: '50%', height: '100%', width: 1, backgroundColor: colors.sheetDivider },
  passedConnector: { backgroundColor: colors.blue },
  stepIcon: { zIndex: 1, backgroundColor: colors.white, borderRadius: 10 },
  stepLabel: { ...ui.label, flex: 1, fontSize: 14 },
  futureStep: { color: bookingColors.copy, fontWeight: '500' },
  stepTime: { ...ui.copy, fontSize: 12 },
})
