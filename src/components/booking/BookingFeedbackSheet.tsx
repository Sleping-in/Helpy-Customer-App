import { useAppLanguage } from '../../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { useEffect, useRef, useState } from 'react'
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { updateLocalBooking } from '../../lib/booking'
import { getBookingDetails, getProfile, sendBookingSupport, submitBookingReview, type HelpyBooking } from '../../lib/helpy-api'
import { colors, radius, space } from '../../lib/theme'
import { BookingSheet } from './BookingSheet'
import { BookingButton, ui } from './BookingUI'

export function BookingFeedbackSheet({ mode, booking, local, onReviewed, onClose }: {
  mode: 'review' | 'support' | 'help'
  booking: HelpyBooking
  local: boolean
  onReviewed: () => void
  onClose: () => void
}) {
  const { t } = useAppLanguage()
  const review = mode === 'review'
  const help = mode === 'help'
  const [rating, setRating] = useState(0)
  const [message, setMessage] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [loadingContact, setLoadingContact] = useState(!review && !local)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const sending = useRef(false)
  const messageLabel = review ? 'Your review' : help ? 'How can we help?' : 'What happened?'
  const ready = Boolean(message.trim()) && (review ? rating > 0 : local || Boolean(name.trim() && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())))

  useEffect(() => {
    if (review || local) return
    let active = true
    void getProfile().then(profile => {
      if (active) {
        setName(profile.name)
        setEmail(profile.email)
      }
    }).catch(() => {
      // The customer can enter their contact details if the profile request fails.
    }).finally(() => { if (active) setLoadingContact(false) })
    return () => { active = false }
  }, [local, review])

  async function submit() {
    if (sending.current || !ready || loadingContact || sent) return
    sending.current = true
    setBusy(true)
    setError('')
    Keyboard.dismiss()
    try {
      if (review) {
        if (local) updateLocalBooking(booking.id, { review: { rating, text: message.trim() } })
        else await submitBookingReview(booking, rating, message)
        onReviewed()
      } else if (local) {
        updateLocalBooking(booking.id, { supportMessage: message.trim() })
      } else {
        await sendBookingSupport({ reference: booking.reference, name, email, message })
      }
      setSent(true)
    } catch (reason) {
      // A successful review can outlive its HTTP response.
      const refreshed = review && !local ? await getBookingDetails(booking.id).catch(() => undefined) : undefined
      if (refreshed?.reviewed) {
        onReviewed()
        setSent(true)
      } else {
        setError(reason instanceof Error && reason.message !== 'Network request failed'
          ? reason.message : 'Check your connection and try again.')
      }
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  const successTitle = review ? 'Review submitted' : local ? 'Test report saved' : 'Message sent to support'
  const formTitle = review ? 'Review your booking' : help ? 'Help with your booking' : 'Report a problem'
  const [closing, setClosing] = useState(false)
  const dismiss = () => { if (!sending.current) setClosing(true) }
  return <BookingSheet title={closing ? undefined : sent ? successTitle : formTitle}
    onClose={dismiss} onDismiss={onClose}
    footer={sent ? <BookingButton label={t('Done')} onPress={dismiss} /> : <BookingButton
      label={busy ? t('Sending…') : review ? t('Submit review') : t('Send to support')}
      disabled={!ready || busy || loadingContact} onPress={() => void submit()} />}>
    {sent ? <View style={styles.success}>
      <Ionicons name="checkmark-circle" size={42} color={colors.blue} />
      <Text style={ui.copy}>{review ? t('Thanks for sharing your experience.') : local ? t('Your message was saved in this test booking.') : t('Helpy support has your booking reference and message.')}</Text>
    </View> : <>
      <Text style={ui.copy}>{review ? t('How was your experience with {provider}?', { provider: booking.provider }) : t('{provider} · Booking {reference}', { provider: booking.provider, reference: booking.reference })}</Text>
      {help ? <Text style={ui.copy}>{t('Tell Helpy support if you need to change the time or cancel.')}</Text> : null}
      {review ? <View style={styles.stars} accessibilityRole="radiogroup" accessibilityLabel={t('Rating')}>
        {[1, 2, 3, 4, 5].map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: value === rating }}
          accessibilityLabel={t('{count} {stars}', { count: value, stars: t(value === 1 ? 'star' : 'stars') })} disabled={busy}
          onPress={() => setRating(value)} style={styles.star}>
          <Ionicons name={rating >= value ? 'star' : 'star-outline'} size={29} color={rating >= value ? '#a96500' : colors.muted} accessible={false} />
        </Pressable>)}
      </View> : !local ? <View style={styles.contact}>
        <Text style={ui.label}>{t('Name')}</Text>
        <TextInput style={styles.input} accessibilityLabel={t('Name')} value={name} onChangeText={setName}
          textContentType="name" autoComplete="name" editable={!loadingContact && !busy} />
        <Text style={ui.label}>{t('Contact email')}</Text>
        <TextInput style={styles.input} accessibilityLabel={t('Contact email')} value={email} onChangeText={setEmail}
          keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType="emailAddress"
          autoComplete="email" editable={!loadingContact && !busy} />
      </View> : null}
      <Text style={ui.label}>{messageLabel}</Text>
      <TextInput style={[styles.input, styles.message]} accessibilityLabel={messageLabel} value={message}
        onChangeText={setMessage} multiline editable={!busy} textAlignVertical="top"
        placeholder={review ? t('Tell others about your service') : t('Tell Helpy support about this booking')}
        placeholderTextColor={colors.muted} />
      {error ? <Text accessibilityRole="alert" style={styles.error}>{t(error)}</Text> : null}
    </>}
  </BookingSheet>
}

const styles = StyleSheet.create({
  stars: { flexDirection: 'row', alignSelf: 'center', maxWidth: '100%', justifyContent: 'space-between' },
  star: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  contact: { gap: space.sm },
  input: { color: colors.ink, fontSize: 16, borderWidth: 1, borderColor: colors.sheetDivider, borderRadius: radius.md, minHeight: 48, padding: space.md },
  message: { minHeight: 108 },
  error: { color: '#9b3024', fontSize: 14, lineHeight: 20 },
  success: { alignItems: 'flex-start', gap: space.sm },
})
