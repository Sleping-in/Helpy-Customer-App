import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { Alert, Linking, Text, View } from 'react-native'
import {
  AccountField, AccountLoading, AccountNotice, AccountPage, AccountRow, accountStyles,
} from '../components/account/AccountUI'
import { BookingSheet } from '../components/booking/BookingSheet'
import { BookingButton } from '../components/booking/BookingUI'
import { useAppLanguage } from '../lib/app-language'
import { getCustomerPolicies, getProfile, sendCustomerSupport } from '../lib/helpy-api'
import { hasUserSession } from '../lib/session'
import { colors } from '../lib/theme'
import { useAccountData } from '../lib/use-account-data'

const policyLabels = {
  terms: { label: 'Terms of service', icon: 'document-text-outline' },
  privacy: { label: 'Privacy policy', icon: 'shield-checkmark-outline' },
  cancellation: { label: 'Cancellation policy', icon: 'receipt-outline' },
  faq: { label: 'FAQs', icon: 'help-circle-outline' },
} as const

async function loadAccount() {
  const signedIn = await hasUserSession()
  const profile = signedIn ? await getProfile().catch(() => undefined) : undefined
  return { signedIn, profile }
}

export default function AccountHelpScreen() {
  const { direction, t } = useAppLanguage()
  const policies = useAccountData(getCustomerPolicies)
  const account = useAccountData(loadAccount)
  const [panel, setPanel] = useState<'message' | 'sent'>()
  const [name, setName] = useState<string>()
  const [email, setEmail] = useState<string>()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const submitting = useRef(false)
  const contactName = name ?? account.data?.profile?.name ?? ''
  const contactEmail = email ?? account.data?.profile?.email ?? ''

  async function open(url: string) {
    try {
      await Linking.openURL(url)
    } catch {
      Alert.alert(t('Couldn’t open this link'), t('Try again'))
    }
  }

  async function send() {
    if (submitting.current) return
    if (!contactName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim()) || !message.trim()) {
      setError(t('Enter your name, a valid email, and a message.'))
      return
    }
    submitting.current = true
    setSending(true)
    setError('')
    try {
      if (!await hasUserSession()) {
        setPanel(undefined)
        router.push('/sign-in')
        return
      }
      await sendCustomerSupport({ name: contactName, email: contactEmail, message })
      setMessage('')
      setPanel('sent')
    } catch {
      setError(t('Couldn’t send your message. Try again.'))
    } finally {
      submitting.current = false
      setSending(false)
    }
  }

  return <AccountPage title={t('Help & policies')}>
    <Text accessibilityRole="header" style={accountStyles.sectionTitle}>{t('Contact support')}</Text>
    <View style={accountStyles.group}>
      <AccountRow icon="call-outline" label={t('Call us')} value="+974 5205 5553" onPress={() => void open('tel:+97452055553')} />
      <View style={accountStyles.divider} />
      <AccountRow icon="mail-outline" label={t('Email us')} onPress={() => void open('mailto:helpyapp.tech@gmail.com')} />
      <View style={accountStyles.divider} />
      <AccountRow icon="globe-outline" label={t('Visit website')} value="helpy.qa" onPress={() => void open('https://www.helpy.qa')} />
      {account.data ? <>
        <View style={accountStyles.divider} />
        <AccountRow icon="chatbubble-outline" label={t(account.data.signedIn ? 'Message us' : 'Sign in to send a message')}
          onPress={() => {
            if (account.data?.signedIn) { setError(''); setPanel('message') }
            else router.push('/sign-in')
          }} />
      </> : null}
    </View>

    <Text accessibilityRole="header" style={accountStyles.sectionTitle}>{t('Policies')}</Text>
    {policies.loading ? <AccountLoading /> : policies.error || !policies.data?.length
      ? <AccountNotice icon="document-outline" title={t('Couldn’t load the policies')} action={t('Try again')}
        onPress={() => void policies.load()} />
      : <View style={accountStyles.group}>
        {policies.data.map((policy, index) => <View key={policy.key}>
          {index > 0 ? <View style={accountStyles.divider} /> : null}
          <AccountRow icon={policyLabels[policy.key].icon} label={t(policyLabels[policy.key].label)}
            onPress={() => void open(policy.url)} />
        </View>)}
      </View>}

    <BookingSheet direction={direction} title={panel ? t(panel === 'sent' ? 'Message sent' : 'Message us') : undefined}
      titleIcon={panel === 'sent' ? <Ionicons name="checkmark-circle" size={28} color={colors.blue} /> : undefined}
      onClose={() => { if (!submitting.current) setPanel(undefined) }}
      footer={panel ? <BookingButton label={t(panel === 'sent' ? 'Done' : sending ? 'Sending…' : 'Send message')}
        disabled={sending} onPress={() => panel === 'sent' ? setPanel(undefined) : void send()} /> : undefined}>
      {panel === 'message' ? <>
        <AccountField label={t('Name')} value={contactName} onChangeText={setName} autoComplete="name" editable={!sending} maxLength={255} />
        <AccountField label={t('Email')} value={contactEmail} onChangeText={setEmail} autoComplete="email" editable={!sending}
          autoCapitalize="none" keyboardType="email-address" maxLength={255} />
        <AccountField label={t('Message')} value={message} onChangeText={setMessage} editable={!sending} multiline maxLength={2500} />
        {error ? <Text accessibilityRole="alert" style={accountStyles.error}>{error}</Text> : null}
      </> : null}
    </BookingSheet>
  </AccountPage>
}
