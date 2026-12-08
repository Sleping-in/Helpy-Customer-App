import { Link, router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Text, type TextInput } from 'react-native'
import { AuthErrorNotice } from '../../components/auth/AuthFeedback'
import { AuthButton, AuthPanel, authForm } from '../../components/auth/AuthPanel'
import { useAuthState } from '../../components/auth/AuthState'
import { EmailField, isEmail, normalizedEmail } from '../../components/auth/EmailField'
import { PhoneField } from '../../components/auth/PhoneField'
import { useAuthAction } from '../../components/auth/useAuthAction'
import { useAppLanguage } from '../../lib/app-language'
import { getOtpChannel, startVerification, type OtpChannel, type VerifyRequest } from '../../lib/helpy-auth'
import { qatarPhone, toInternationalPhone } from '../../lib/phone'

export default function SignInScreen() {
  const { t } = useAppLanguage()
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>()
  const params = returnTo === 'giveaway' ? { returnTo } : undefined
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState(qatarPhone)
  const [channel, setChannel] = useState<OtpChannel | null>(null)
  const emailRef = useRef<TextInput>(null)
  const phoneRef = useRef<TextInput>(null)
  const { setAttempt, setSocialSession } = useAuthState()
  const { busy, notice, fieldError, setFieldError, clearError, run } = useAuthAction()
  const connectionError = notice?.kind === 'connection'

  useEffect(() => {
    let mounted = true
    void getOtpChannel().then(value => {
      if (mounted) setChannel(value)
    }).catch(() => undefined)
    return () => { mounted = false }
  }, [])

  function submit() {
    const address = normalizedEmail(email)
    const number = toInternationalPhone(phone)
    void run('sign-in', async () => {
      const selected = channel ?? await getOtpChannel()
      setChannel(selected)
      if (selected === 'email' && !isEmail(address)) {
        setFieldError('email', 'Enter a valid email address.')
        emailRef.current?.focus()
        return
      }
      if (selected === 'sms' && !number) {
        setFieldError('phone', 'Enter a valid mobile number.')
        phoneRef.current?.focus()
        return
      }
      const attempt: VerifyRequest = {
        kind: 'login', channel: selected, email: selected === 'email' ? address : '', phone: number ?? '',
      }
      await startVerification(attempt)
      setSocialSession(null)
      setAttempt(attempt)
      router.push({ pathname: '/verify', params })
    })
  }

  return (
    <AuthPanel title={t('Sign in')} illustration={require('../../../assets/helpy/helper-reading-letter.png')} busy={busy} languageButton footer={<>
      <AuthButton label={connectionError ? t('Try again') : t('Send code')} busy={busy} onPress={submit} />
      <Text style={authForm.switch}>{t('New to Helpy?')} <Link href={{ pathname: '/sign-up', params }} style={authForm.link}>{t('Create an account')}</Link></Text>
    </>}>
      {channel === 'sms'
        ? <PhoneField value={phone} inputRef={phoneRef} error={fieldError('phone')}
          onChange={value => { setPhone(value); clearError('phone') }} onNext={submit} />
        : <EmailField value={email} inputRef={emailRef} error={fieldError('email')}
          onChange={value => { setEmail(value); clearError('email') }} onNext={submit} />}
      {!connectionError && <Text style={authForm.help}>{t(channel === 'sms' ? 'We’ll text you a six-digit code.' : 'We’ll email you a six-digit code.')}</Text>}
      <AuthErrorNotice notice={notice} onRetry={submit} />
    </AuthPanel>
  )
}
