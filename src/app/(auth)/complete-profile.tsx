import { useAppLanguage } from '../../lib/app-language'
import { Link, Redirect, router } from 'expo-router'
import { useRef, useState } from 'react'
import { Keyboard, Text, TextInput } from 'react-native'
import { AuthErrorNotice } from '../../components/auth/AuthFeedback'
import { AuthButton, AuthPanel, authForm } from '../../components/auth/AuthPanel'
import { useAuthState } from '../../components/auth/AuthState'
import { EmailField, isEmail, normalizedEmail } from '../../components/auth/EmailField'
import { PhoneField } from '../../components/auth/PhoneField'
import { useAuthAction } from '../../components/auth/useAuthAction'
import { activateAuthSession, saveSocialContact } from '../../lib/helpy-auth'
import { parsePhoneDraft, qatarPhone, toInternationalPhone } from '../../lib/phone'

export default function CompleteProfileScreen() {
  const { t } = useAppLanguage()
  const { socialSession } = useAuthState()
  const initialEmail = normalizedEmail(socialSession?.profile?.email ?? '')
  const needsEmail = !initialEmail || initialEmail.endsWith('@privaterelay.appleid.com')
  const initialPhone = socialSession?.profile?.phone_number ?? ''
  const [email, setEmail] = useState(needsEmail ? '' : initialEmail)
  const [phone, setPhone] = useState(() =>
    initialPhone ? parsePhoneDraft(qatarPhone, '+' + initialPhone.replace(/^\+/, '')) : qatarPhone,
  )
  const emailRef = useRef<TextInput>(null)
  const phoneRef = useRef<TextInput>(null)
  const { busy, notice, fieldError, setFieldError, clearError, run } = useAuthAction()

  if (!socialSession) return <Redirect href="/welcome" />
  const session = socialSession

  function submit() {
    const address = normalizedEmail(email)
    const number = toInternationalPhone(phone)
    if (!isEmail(address)) { setFieldError('email', 'Enter a valid email address.'); emailRef.current?.focus(); return }
    if (!number) { setFieldError('phone', 'Enter a valid mobile number.'); phoneRef.current?.focus(); return }
    void run('profile', async () => {
      await saveSocialContact(session, address, number)
      await activateAuthSession(session)
      Keyboard.dismiss()
      router.dismissTo('/home')
    })
  }

  return (
    <AuthPanel title={t('Complete your profile')} illustration={require('../../../assets/helpy/helper-profile.png')} busy={busy} footer={<>
      <AuthButton label={notice?.kind === 'connection' ? t('Try again') : t('Continue')} busy={busy} onPress={submit} />
      <Link href="/sign-in" style={[authForm.switch, authForm.link]}>Sign in to an existing account</Link>
    </>}>
      <Text style={authForm.help}>Add your contact details to finish setting up your account.</Text>
      <EmailField next editable={needsEmail} inputRef={emailRef} value={email} error={fieldError('email')}
        onChange={value => { setEmail(value); clearError('email') }} onNext={() => phoneRef.current?.focus()} />
      <PhoneField value={phone} inputRef={phoneRef} error={fieldError('phone')}
        onChange={value => { setPhone(value); clearError('phone') }} onNext={submit} />
      <AuthErrorNotice notice={notice} onRetry={submit} />
    </AuthPanel>
  )
}
