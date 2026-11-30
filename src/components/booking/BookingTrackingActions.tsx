import { useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useAppLanguage } from '../../lib/app-language'
import type { BookingTracking, CustomerTrackingUpdate } from '../../lib/booking-tracking'
import { colors, radius, space } from '../../lib/theme'
import { BookingSheet } from './BookingSheet'
import { openTrackingLink } from './BookingTrackingPanel'
import { BookingButton, BookingFooter, ui } from './BookingUI'

export function hasTrackingAction(tracking: BookingTracking | undefined, hasChat: boolean) {
  return Boolean(tracking?.active && (
    (tracking.booking_type_id === 1 && tracking.booking_status === 0 && !tracking.arrived_at) ||
    (tracking.booking_type_id === 3 && tracking.booking_status === 0 && hasChat) ||
    tracking.delivery?.review_status === 'pending' || tracking.meeting_url
  ))
}

export function BookingTrackingActions({ tracking, update, saving, error, onMessage, unread }: {
  tracking: BookingTracking
  update: (value: CustomerTrackingUpdate) => Promise<boolean>
  saving: boolean
  error?: string
  onMessage?: () => void
  unread: boolean
}) {
  const { t, direction } = useAppLanguage()
  const [sheet, setSheet] = useState<'eta' | 'accept' | 'changes'>()
  const [text, setText] = useState('')
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState(false)
  const showActions = hasTrackingAction(tracking, Boolean(onMessage))
  const branch = tracking.booking_type_id === 1
  const enRoute = Boolean(tracking.departed_at)
  const delivery = tracking.delivery
  const review = delivery?.review_status === 'pending'
  const eta = Number(text.trim())
  const invalidEta = text.trim() !== '' && (!/^\d+$/.test(text.trim()) || eta < 1 || eta > 120)
  const action = branch ? enRoute ? 'I’m here' : 'On my way'
    : review ? 'Accept delivery' : tracking.meeting_url ? 'Join session' : 'Message provider'

  function present(next: NonNullable<typeof sheet>) {
    setText('')
    setSheet(next)
  }

  async function save(payload: CustomerTrackingUpdate) {
    if (await update(payload)) setSheet(undefined)
  }

  async function primary() {
    if (branch) {
      if (enRoute) await save({ action: 'arrive' })
      else present('eta')
    } else if (review) present('accept')
    else if (tracking.meeting_url) {
      setJoining(true)
      setJoinError(false)
      try { await openTrackingLink(tracking.meeting_url) }
      catch { setJoinError(true) }
      finally { setJoining(false) }
    } else onMessage?.()
  }

  function submit() {
    if (sheet === 'eta') {
      if (!invalidEta) void save({ action: 'depart', ...(text.trim() ? { eta_minutes: eta } : {}) })
    } else if (delivery && sheet === 'changes' && text.trim()) {
      void save({ action: 'request_changes', delivery_id: delivery.id, note: text.trim() })
    } else if (delivery && sheet === 'accept') {
      void save({ action: 'accept_delivery', delivery_id: delivery.id })
    }
  }

  return <>
    {showActions ? <BookingFooter>
      {!sheet && (error || joinError) ? <Text accessibilityRole="alert" style={ui.copy}>{t(error || 'Couldn’t open the link. Try again.')}</Text> : null}
      <BookingButton label={t(action)} disabled={saving || joining} onPress={() => void primary()}
        indicator={unread && action === 'Message provider' ? t('Unread message') : undefined} />
      {branch || review || (onMessage && action !== 'Message provider') ? <View style={styles.links}>
        {branch ? <Pressable style={ui.linkButton} accessibilityRole="button" disabled={saving}
          onPress={() => enRoute ? present('eta') : void save({ action: 'arrive' })}>
          <Text style={ui.link}>{t(enRoute ? 'Update ETA' : 'I’m here')}</Text>
        </Pressable> : null}
        {review ? <Pressable style={ui.linkButton} accessibilityRole="button" disabled={saving} onPress={() => present('changes')}>
          <Text style={ui.link}>{t('Request changes')}</Text>
        </Pressable> : null}
        {onMessage && action !== 'Message provider' ? <Pressable style={[ui.linkButton, styles.chat]} accessibilityRole="button"
          accessibilityValue={unread ? { text: t('Unread message') } : undefined} onPress={onMessage}>
          <Text style={ui.link}>{t('Message provider')}</Text>
          {unread ? <View style={styles.unread} /> : null}
        </Pressable> : null}
      </View> : null}
    </BookingFooter> : null}
    <BookingSheet title={showActions ? (sheet === 'eta' ? 'Share your estimated arrival' : sheet === 'accept' ? 'Accept this delivery?'
      : sheet === 'changes' ? 'Request changes' : undefined) : undefined}
      onClose={() => { if (!saving) setSheet(undefined) }}
      onDismiss={() => { if (!showActions) setSheet(undefined) }}
      footer={sheet ? <BookingButton label={t(sheet === 'eta'
        ? text.trim() ? enRoute ? 'Update ETA' : 'Share ETA' : 'Continue without ETA'
        : sheet === 'accept' ? 'Accept delivery' : 'Send request')}
      onPress={submit} disabled={saving || (sheet === 'eta' && invalidEta) || (sheet === 'changes' && !text.trim())} /> : undefined}>
      {sheet === 'eta' ? <>
        <Text style={ui.copy}>{t('You can share how many minutes away you are.')}</Text>
        <TextInput accessibilityLabel={t('Minutes until arrival')} placeholder={t('Minutes until arrival')}
          value={text} onChangeText={value => setText(value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16)))}
          keyboardType="number-pad" maxLength={3} editable={!saving} style={[styles.input, { direction }]} />
        {invalidEta ? <Text style={ui.copy}>{t('Enter 1 to 120 minutes.')}</Text> : null}
      </> : sheet === 'changes' ? <>
        <Text style={ui.copy}>{t('Tell your provider what you’d like changed.')}</Text>
        <TextInput accessibilityLabel={t('Changes requested')} placeholder={t('Changes requested')} multiline value={text}
          onChangeText={setText} maxLength={1000} editable={!saving} style={[styles.input, styles.note, { direction }]} />
      </> : sheet === 'accept' ? <Text style={ui.copy}>{t('This tells your provider you’ve approved the file.')}</Text> : null}
      {sheet && error ? <Text accessibilityRole="alert" style={ui.copy}>{t(error)}</Text> : null}
    </BookingSheet>
  </>
}

const styles = StyleSheet.create({
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.lg },
  chat: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  unread: { width: 7, height: 7, borderRadius: radius.circle, backgroundColor: colors.blue },
  input: { borderRadius: radius.lg, backgroundColor: colors.categoryTint, color: colors.ink, fontSize: 16, minHeight: 50, padding: space.md },
  note: { minHeight: 100, textAlignVertical: 'top' },
})
