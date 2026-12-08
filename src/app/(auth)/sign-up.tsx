import { useAppLanguage } from '../../lib/app-language'
import { Link, router, useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { Platform, Text, TextInput, View } from 'react-native'
import { AuthErrorNotice, AuthFieldError, invalidInput } from '../../components/auth/AuthFeedback'
import { AuthButton, AuthPanel, authForm } from '../../components/auth/AuthPanel'
import { useAuthState } from '../../components/auth/AuthState'
import { EmailField, isEmail, normalizedEmail } from '../../components/auth/EmailField'
import { PhoneField } from '../../components/auth/PhoneField'
import { useAuthAction } from '../../components/auth/useAuthAction'
import { getOtpChannel, startVerification, type VerifyRequest } from '../../lib/helpy-auth'
import { qatarPhone, toInternationalPhone } from '../../lib/phone'

export default function SignUpScreen() {
  const { t } = useAppLanguage()
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>()
  const params = returnTo === 'giveaway' ? { returnTo } : undefined
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState(qatarPhone)
  const nameRef = useRef<TextInput>(null)
  const emailRef = useRef<TextInput>(null)
  const phoneRef = useRef<TextInput>(null)
  const { setAttempt, setSocialSession } = useAuthState()
  const { busy, notice, fieldError, setFieldError, clearError, run } = useAuthAction()
  const nameError = fieldError('name')

  function submit() {
    const fullName = name.trim()
    const address = normalizedEmail(email)
    const number = toInternationalPhone(phone)
    if (!fullName) { setFieldError('name', 'Enter your full name.'); nameRef.current?.focus(); return }
    if (!isEmail(address)) { setFieldError('email', 'Enter a valid email address.'); emailRef.current?.focus(); return }
    if (!number) { setFieldError('phone', 'Enter a valid mobile number.'); phoneRef.current?.focus(); return }
    void run('sign-up', async () => {
      const channel = await getOtpChannel()
      const attempt: VerifyRequest = { kind: 'register', channel, name: fullName, email: address, phone: number }
      await startVerification(attempt)
      setSocialSession(null)
      setAttempt(attempt)
      router.push({ pathname: '/verify', params })
    })
  }

  return (
    <AuthPanel title={t('Create an account')} illustration={require('../../../assets/helpy/helper-sign-up.png')} busy={busy} tallForm footer={<>
      <AuthButton label={notice?.kind === 'connection' ? t('Try again') : t('Send code')} onPress={submit} busy={busy} />
      <Text style={authForm.switch}>{t('Already have an account?')} <Link href={{ pathname: '/sign-in', params }} style={authForm.link}>{t('Sign in')}</Link></Text>
    </>}>
      <View style={authForm.field}>
        <Text style={authForm.label}>{t('Full name')}</Text>
        <TextInput ref={nameRef} accessibilityLabel={t('Full name')} accessibilityHint={nameError} value={name}
          autoComplete={Platform.OS === 'ios' ? undefined : 'name'}
          textContentType={Platform.OS === 'ios' ? 'name' : undefined}
          autoCapitalize="words" submitBehavior="submit" returnKeyType="next"
          placeholder={t('Enter your full name')} placeholderTextColor="#6b7280" style={[authForm.input, !!nameError && invalidInput]}
          onChangeText={value => { setName(value); clearError('name') }} onSubmitEditing={() => emailRef.current?.focus()} />
        <AuthFieldError message={nameError} />
      </View>
      <EmailField inputRef={emailRef} next value={email} error={fieldError('email')} onChange={value => { setEmail(value); clearError('email') }}
        onNext={() => phoneRef.current?.focus()} />
      <PhoneField inputRef={phoneRef} value={phone} error={fieldError('phone')} onChange={value => { setPhone(value); clearError('phone') }} onNext={submit} />
      <AuthErrorNotice notice={notice} onRetry={submit} />
    </AuthPanel>
  )
}
