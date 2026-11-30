import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui'
import {
  accessibilityHidden, activityBackgroundTint, aspectRatio, background, font, foregroundStyle, frame,
  layoutPriority, lineLimit, padding, resizable,
} from '@expo/ui/swift-ui/modifiers'
import { Asset } from 'expo-asset'
import { File } from 'expo-file-system'
import * as SecureStore from 'expo-secure-store'
import { createLiveActivity, widgetsDirectory, type LiveActivity } from 'expo-widgets'
import { currentAppLanguage } from '../../lib/app-language'
import { syncPushRegistration } from '../../lib/firebase-push'
import { saveBookingLiveActivity, type LiveActivityArtwork } from '../../lib/helpy-api'
import { hasUserSession, readAccessToken } from '../../lib/session'
import type { BookingActivityUpdate } from './BookingActivitySync'

type ActivityContent = Pick<BookingActivityUpdate, 'awaiting' | 'schedule' | 'shortTime' | 'language'> & { helper?: string; logo?: string }
const bookingActivity = createLiveActivity<ActivityContent>('HelpyBooking', (props, environment) => {
  'widget'
  const stale = environment.isStale === true
  const arabic = props.language === 'ar'
  const title = stale ? (arabic ? 'تحديث الحجز' : 'Booking update')
    : props.awaiting ? (arabic ? 'بانتظار الرد' : 'Awaiting response') : arabic ? 'تم تأكيد الحجز' : 'Booking confirmed'
  const caption = stale ? (arabic ? 'افتح هيلبي لعرض أحدث حالة' : 'Open Helpy for the latest status') : props.schedule
  const icon = stale ? 'arrow.clockwise' : props.awaiting ? 'clock' : 'checkmark.circle.fill'
  const tint = '#064CD7'
  return {
    banner: <HStack alignment="center" spacing={0} modifiers={[
      padding({ leading: 16 }), background(tint), activityBackgroundTint(tint),
    ]}>
      <VStack alignment="leading" spacing={5} modifiers={[padding({ vertical: 12 }), layoutPriority(1)]}>
        {props.logo ? <Image uiImage={props.logo} modifiers={[resizable(), aspectRatio({ contentMode: 'fit' }), frame({ width: 29, height: 16 }), accessibilityHidden(true)]} />
          : <Image systemName={icon} size={16} color="#FFFFFF" modifiers={[accessibilityHidden(true)]} />}
        <Text modifiers={[font({ textStyle: 'headline', weight: 'bold' }), foregroundStyle('#FFFFFF')]}>{title}</Text>
        <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' }), foregroundStyle('#E3EEFF')]}>{caption}</Text>
      </VStack>
      <Spacer minLength={8} />
      {props.helper && !stale ? <Image uiImage={props.helper} modifiers={[
        resizable(), aspectRatio({ contentMode: 'fit' }), frame({ width: 116, height: 112 }),
        padding({ trailing: 3 }), accessibilityHidden(true),
      ]} /> : <Spacer minLength={8} />}
    </HStack>,
    bannerSmall: <VStack alignment="leading" spacing={4} modifiers={[padding({ all: 10 })]}>
      <Image systemName={icon} size={15} color="#397EFF" />
      <Text modifiers={[font({ textStyle: 'headline' }), lineLimit(2)]}>{title}</Text>
      <Text modifiers={[font({ textStyle: 'caption' }), lineLimit(2)]}>{caption}</Text>
    </VStack>,
    compactLeading: <Image systemName={icon} size={15} color="#6FA4FF" />,
    compactTrailing: <Text modifiers={[font({ textStyle: 'caption2', weight: 'semibold' }), foregroundStyle('#FFFFFF')]}>
      {stale ? 'Helpy' : props.shortTime}
    </Text>,
    minimal: <Image systemName={icon} size={15} color="#6FA4FF" />,
    expandedLeading: <Image systemName={icon} size={20} color="#6FA4FF" />,
    expandedTrailing: <Text modifiers={[font({ textStyle: 'caption', weight: 'semibold' }), foregroundStyle('#D6E6FF')]}>Helpy</Text>,
    expandedBottom: <VStack alignment="leading" spacing={4} modifiers={[padding({ horizontal: 14, bottom: 7 })]}>
      <Text modifiers={[font({ textStyle: 'headline', weight: 'bold' }), foregroundStyle('#FFFFFF')]}>{title}</Text>
      <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle('#D6E6FF')]}>{caption}</Text>
    </VStack>,
  }
})

const storageKey = 'helpy_booking_activity_v1'
type ActivityRecord = { bookingId: string; id: string; signature: string }
let saved: ActivityRecord | null | undefined
type ActivityObservation = { id: string; language: string; stop: () => void; refresh: () => void; sent?: string; pending?: string }
let watching: ActivityObservation | undefined
let tokenWrites = Promise.resolve()

function stopWatching() {
  watching?.stop()
  watching = undefined
}

function watchActivityToken(activity: LiveActivity<ActivityContent>, update: BookingActivityUpdate, artwork: LiveActivityArtwork) {
  if (!/^[1-9]\d*$/.test(update.bookingId)) return
  const id = activity.getId()
  if (watching?.id !== id || watching.language !== update.language) {
    stopWatching()
    const observation: ActivityObservation = { id, language: update.language, stop: () => {}, refresh: () => {} }
    watching = observation
    const register = (token: string | null) => {
      if (!token || watching !== observation || observation.sent === token || observation.pending === token) return
      observation.pending = token
      tokenWrites = tokenWrites.then(async () => {
        const accessToken = await readAccessToken()
        if (!accessToken || await syncPushRegistration() !== 'enabled' || watching !== observation
          || accessToken !== await readAccessToken() || observation.pending !== token) return
        await saveBookingLiveActivity(accessToken, { bookingId: update.bookingId, activityId: id, token, language: update.language, artwork })
        if (watching === observation && observation.pending === token) observation.sent = token
      }).catch(() => {
        // Keep the local activity visible and retry registration on foreground refresh.
      }).finally(() => {
        if (observation.pending === token) observation.pending = ''
      })
    }
    const subscription = activity.addPushTokenListener(event => { register(event.pushToken) })
    observation.stop = () => subscription.remove()
    observation.refresh = () => { void activity.getPushToken().then(register).catch(() => undefined) }
  }
  watching?.refresh()
}

async function removeServerActivity(record: ActivityRecord) {
  if (!/^[1-9]\d*$/.test(record.bookingId) || !await hasUserSession()) return
  const accessToken = await readAccessToken()
  if (!accessToken) return
  await saveBookingLiveActivity(accessToken, { bookingId: record.bookingId, activityId: record.id, token: '', language: currentAppLanguage() })
}

async function sharedActivityImage(source: number, name: string) {
  if (!widgetsDirectory) return undefined
  try {
    const asset = Asset.fromModule(source)
    await asset.downloadAsync()
    if (!asset.localUri) return undefined
    const destination = new File(widgetsDirectory, `helpy-booking-${name}-${asset.hash ?? 'v1'}.png`)
    if (!destination.exists) new File(asset.localUri).copy(destination)
    return destination.uri
  } catch {
    return undefined
  }
}

export async function reconcileBookingActivity(update: BookingActivityUpdate | undefined, isCurrent: () => boolean) {
  if (saved === undefined) {
    saved = await SecureStore.getItemAsync(storageKey)
      .then(value => value ? JSON.parse(value) as ActivityRecord : null)
      .catch(() => null)
  }
  if (!isCurrent()) return

  const instances = bookingActivity.getInstances()
  const current = saved?.bookingId === update?.bookingId ? instances.find(instance => instance.getId() === saved?.id) : undefined
  await Promise.all(instances.filter(instance => instance !== current).map(instance => instance.end('immediate')))
  if (!isCurrent()) return
  if (!current) {
    stopWatching()
    if (saved) void removeServerActivity(saved).catch(() => undefined)
  }

  if (!update) {
    if (saved) {
      saved = null
      await SecureStore.deleteItemAsync(storageKey).catch(() => undefined)
    }
    return
  }

  const signature = JSON.stringify([update.bookingId, update.awaiting, update.schedule, update.deadline, update.language])
  // Preserve the user's dismissal until the booking or its status changes.
  if (!current && saved?.signature === signature) return

  const [pending, confirmed, logo] = await Promise.all([
    sharedActivityImage(require('../../../assets/helpy/booking/activity-awaiting-response.png'), 'pending'),
    sharedActivityImage(require('../../../assets/helpy/booking/activity-confirmed.png'), 'confirmed'),
    sharedActivityImage(require('../../../assets/helpy/booking/activity-logo.png'), 'logo'),
  ])
  const content: ActivityContent = {
    awaiting: update.awaiting,
    language: update.language,
    schedule: update.schedule,
    shortTime: update.shortTime,
    helper: update.awaiting ? pending : confirmed,
    logo,
  }
  if (!isCurrent()) return

  const expires = new Date(Math.min(update.deadline ?? Infinity, Date.now() + 30 * 60_000))
  const activity = current ?? bookingActivity.start(content, `helpy://booking-detail?id=${encodeURIComponent(update.bookingId)}`, expires)
  if (current) await current.update(content, expires)
  watchActivityToken(activity, update, { pending, confirmed, logo })
  if (saved?.signature !== signature || saved.id !== activity.getId()) {
    saved = { bookingId: update.bookingId, id: activity.getId(), signature }
    await SecureStore.setItemAsync(storageKey, JSON.stringify(saved)).catch(() => undefined)
  }
}
