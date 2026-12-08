import { useAppLanguage } from '../../lib/app-language'
import { Redirect, router, useLocalSearchParams, useNavigation, type NativeStackNavigationProp } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { AuthErrorNotice, AuthFieldError, invalidInput } from '../../components/auth/AuthFeedback'
import { AuthButton, AuthPanel, authBlue, authForm, authInk } from '../../components/auth/AuthPanel'
import { useAuthState } from '../../components/auth/AuthState'
import { useAuthAction } from '../../components/auth/useAuthAction'
import { activateAuthSession, finishVerification, HelpyAuthError, startVerification } from '../../lib/helpy-auth'
import { asciiDigits } from '../../lib/phone'

const RESEND_PAUSE_SECONDS = 30
const CODE_LENGTH = 6

export default function VerifyScreen() {
  const { t } = useAppLanguage()
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>()
  const { attempt } = useAuthState()
  const navigation = useNavigation<NativeStackNavigationProp<{ verify: undefined }>>()
  const [code, setCode] = useState('')
  const [focused, setFocused] = useState(false)
  const [resendUntil, setResendUntil] = useState(() => Date.now() + RESEND_PAUSE_SECONDS * 1000)
  const [now, setNow] = useState(Date.now)
  const { busy, notice, fieldError, setFieldError, clearError, run } = useAuthAction()
  const input = useRef<TextInput>(null)
  const focusAfterResend = useRef(false)
  const remaining = Math.max(0, Math.ceil((resendUntil - now) / 1000))
  const codeError = fieldError('code')
  const codeExpired = notice?.action === 'resend'
  const canResendFromNotice = codeExpired && remaining === 0
  const connectionError = notice?.kind === 'connection'
  const retryingResend = connectionError && notice.operation === 'resend'

  useEffect(() => navigation.addListener('transitionEnd', ({ data }) => {
    if (!data.closing) input.current?.focus()
  }), [navigation])

  useEffect(() => {
    if (busy || !focusAfterResend.current) return
    focusAfterResend.current = false
    input.current?.focus()
  }, [busy, resendUntil])

  useEffect(() => {
    if (remaining === 0) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [remaining])

  if (!attempt) return <Redirect href="/welcome" />
  const details = attempt
  const isSms = details.channel === 'sms'

  function verify() {
    if (codeExpired) return
    if (code.length !== CODE_LENGTH) { setFieldError('code', 'Enter all six digits.'); input.current?.focus(); return }
    void run('verify', async () => {
      const session = await finishVerification(details, code)
      await activateAuthSession(session)
      Keyboard.dismiss()
      router.dismissTo(returnTo === 'giveaway' ? '/giveaway' : '/home')
    })
  }

  function resend() {
    if (remaining > 0) return
    void run('resend', async () => {
      try {
        await startVerification(details)
      } catch (reason) {
        if (reason instanceof HelpyAuthError && reason.status === 429) {
          setResendUntil(Date.now() + (reason.retryAfter ?? RESEND_PAUSE_SECONDS) * 1000)
        }
        throw reason
      }
      setResendUntil(Date.now() + RESEND_PAUSE_SECONDS * 1000)
      setNow(Date.now())
      setCode('')
      focusAfterResend.current = true
    })
  }

  return (
    <AuthPanel title={isSms ? t('Verify your number') : t('Verify your email')}
      illustration={require('../../../assets/helpy/helper-verify.png')} busy={busy}
      footer={<AuthButton label={connectionError ? t('Try again') : t('Verify')} busy={busy} disabled={codeExpired}
        onPress={retryingResend ? resend : verify} />}>
      <Text style={authForm.help}>{t('Enter the six-digit code sent to')} <Text style={styles.destination}>
        {isSms ? `+${details.phone}` : details.email}
      </Text></Text>
      <View style={styles.codeInput}>
        <TextInput ref={input} accessibilityLabel={t('Six-digit verification code')} accessibilityHint={codeError}
          autoFocus={Platform.OS === 'web'} keyboardType="number-pad"
          autoComplete={Platform.OS === 'ios' ? undefined : isSms ? 'sms-otp' : 'one-time-code'}
          textContentType={Platform.OS === 'ios' ? 'oneTimeCode' : undefined}
          importantForAutofill="yes" caretHidden editable={!busy}
          underlineColorAndroid="transparent" returnKeyType="done" submitBehavior="submit"
          value={code} onChangeText={value => { setCode(asciiDigits(value).replace(/\D/g, '').slice(0, CODE_LENGTH)); clearError('code') }}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          onSubmitEditing={verify} style={styles.input} />
        <View style={styles.boxes} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
          {Array.from({ length: CODE_LENGTH }, (_, index) => (
            <View key={index} style={[styles.box, focused && index === Math.min(code.length, CODE_LENGTH - 1) && styles.selected,
              !!codeError && invalidInput]}>
              <Text style={styles.digit}>{code[index]}</Text>
            </View>
          ))}
        </View>
      </View>
      <AuthFieldError message={codeError} />
      <AuthErrorNotice notice={notice} onRetry={notice?.operation === 'resend' ? resend : verify}
        onResend={canResendFromNotice ? resend : undefined} />
      {!canResendFromNotice && !retryingResend && (
        <Pressable accessibilityRole="button" disabled={remaining > 0 || busy} onPress={resend} style={styles.resend}>
          <Text style={[authForm.link, remaining > 0 && styles.disabled]}>{remaining > 0 ? t('Resend code in {seconds}s', { seconds: remaining }) : t('Resend code')}</Text>
        </Pressable>
      )}
    </AuthPanel>
  )
}

const styles = StyleSheet.create({
  destination: { color: authInk, fontWeight: '700' },
  codeInput: { minHeight: 54 },
  boxes: { backgroundColor: '#fff', ...Platform.select({ web: { writingDirection: 'ltr' }, default: { direction: 'ltr' } }), flexDirection: 'row', gap: 8 },
  box: { flex: 1, height: 54, borderRadius: 12, borderWidth: 1, borderColor: '#a9afb9', alignItems: 'center', justifyContent: 'center' },
  selected: { borderColor: authBlue, borderWidth: 2 },
  digit: { color: authInk, fontSize: 24, fontWeight: '700', fontVariant: ['tabular-nums'] },
  input: { ...StyleSheet.absoluteFill, color: 'transparent', backgroundColor: 'transparent', padding: 0, fontSize: 16 },
  resend: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  disabled: { color: '#626d7c' },
})
