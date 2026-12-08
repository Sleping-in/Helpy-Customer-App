import { Ionicons } from '@expo/vector-icons'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { Alert, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { AccountField, AccountRow, accountStyles } from '../../components/account/AccountUI'
import { BookingSheet } from '../../components/booking/BookingSheet'
import { BookingButton, BookingHeader, bookingColors, ui } from '../../components/booking/BookingUI'
import { saveAppLanguage, useAppLanguage, type AppLanguage } from '../../lib/app-language'
import { releasePushRegistration } from '../../lib/firebase-push'
import { clearCustomerBookingActivity } from '../../components/booking/BookingActivitySync'
import {
  deleteCustomerAccount, getProfile, HelpyApiError, logout, updateCustomerLanguage, updateProfile,
  type HelpyProfile, type PhotoUpload,
} from '../../lib/helpy-api'
import { chooseProfilePhoto } from '../../lib/profile-photo'
import { clearSession, hasUserSession } from '../../lib/session'
import { colors, radius, space, touch } from '../../lib/theme'

type Draft = Pick<HelpyProfile, 'name' | 'nameAr' | 'email' | 'phone' | 'about'> & { photo?: PhotoUpload }
type ProfileState = { profile: HelpyProfile; refreshFailed?: boolean } | { issue: 'sign-in' | 'request' }
type Panel = 'edit' | 'language' | 'delete' | 'sign-out'
type Action = 'photo' | 'save' | 'switch' | 'delete' | 'sign-out'
const PHOTO_FORMAT_ERROR = 'Choose a JPG or PNG photo under 2 MB.'

export default function ProfileScreen() {
  const { width, fontScale } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  const { language, direction, t } = useAppLanguage()
  const [state, setState] = useState<ProfileState>()
  const [draft, setDraft] = useState<Draft>()
  const [panel, setPanel] = useState<Panel>()
  const [refreshing, setRefreshing] = useState(false)
  const [pending, setPending] = useState<Action>()
  const [formError, setFormError] = useState('')
  const operation = useRef(0)
  const action = useRef<Action | undefined>(undefined)
  const profile = state && 'profile' in state ? state.profile : undefined
  const showHelper = width >= 350 && fontScale < 1.35

  const load = useCallback(async (pullToRefresh = false) => {
    const id = ++operation.current
    if (pullToRefresh) setRefreshing(true)
    try {
      const account = await hasUserSession() ? { profile: await getProfile() } : { issue: 'sign-in' as const }
      if (operation.current === id) setState(account)
    } catch (error) {
      if (operation.current !== id) return
      const expired = error instanceof HelpyApiError && error.status === 401
      setState(previous => expired ? { issue: 'sign-in' }
        : previous && 'profile' in previous ? { ...previous, refreshFailed: true } : { issue: 'request' })
    } finally {
      if (operation.current === id) setRefreshing(false)
    }
  }, [])

  useFocusEffect(useCallback(() => {
    void load()
    return () => { operation.current += 1 }
  }, [load]))

  function openPanel(next: Panel) {
    if (action.current) return
    setFormError('')
    setPanel(next)
  }

  function closePanel() {
    if (!action.current) setPanel(undefined)
  }

  function openEditor() {
    if (!profile || action.current) return
    setDraft({ name: profile.name, nameAr: profile.nameAr, email: profile.email, phone: profile.phone, about: profile.about })
    openPanel('edit')
  }

  function begin(next: Action) {
    if (action.current) return false
    action.current = next
    setPending(next)
    setFormError('')
    return true
  }

  function finish() {
    action.current = undefined
    setPending(undefined)
  }

  function edit(field: Exclude<keyof Draft, 'photo'>, value: string) {
    setFormError('')
    setDraft(previous => previous ? { ...previous, [field]: value } : undefined)
  }

  async function pickPhoto() {
    if (!begin('photo')) return
    try {
      const photo = await chooseProfilePhoto()
      if (photo) setDraft(previous => previous ? { ...previous, photo } : undefined)
    } catch (error) {
      setFormError(t(error instanceof Error && error.message === PHOTO_FORMAT_ERROR
        ? PHOTO_FORMAT_ERROR : 'Couldn’t open the photo picker. Try again.'))
    } finally {
      finish()
    }
  }

  async function save() {
    if (!draft || !profile || action.current) return
    const name = draft.name.trim()
    const nameAr = draft.nameAr.trim()
    const email = (profile.email || draft.email).trim()
    const phone = (profile.phone || draft.phone).trim().replace(/^\+/, '').replace(/[ ()-]/g, '')
    const about = draft.about.trim()
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{8,15}$/.test(phone)) {
      setFormError(t('Enter your name, a valid email, and a phone number with its country code.'))
      return
    }
    if (!begin('save')) return
    try {
      await updateProfile({ name, nameAr, email, phone, about, photo: draft.photo })
      setState({ profile: { ...profile, name, nameAr, email, phone, about, image: draft.photo?.uri || profile.image } })
      setPanel(undefined)
      void load()
    } catch (error) {
      setFormError(error instanceof HelpyApiError && error.status >= 400 && error.status < 500
        ? error.message : t('Couldn’t save your profile. Try again.'))
    } finally {
      finish()
    }
  }

  async function switchLanguage(next: AppLanguage) {
    if (next === language) { setPanel(undefined); return }
    if (!begin('switch')) return
    try {
      if (await hasUserSession()) await updateCustomerLanguage(next)
      await saveAppLanguage(next)
      setPanel(undefined)
    } catch {
      setFormError(t('Couldn’t change your language. Try again.'))
    } finally {
      finish()
    }
  }

  async function leaveAccount() {
    operation.current += 1
    try {
      await clearSession()
      await clearCustomerBookingActivity().catch(() => undefined)
    } finally {
      setPanel(undefined)
      setState({ issue: 'sign-in' })
      router.dismissTo('/welcome')
    }
  }

  async function deleteAccount() {
    if (!profile || !begin('delete')) return
    try {
      await deleteCustomerAccount()
    } catch (error) {
      setFormError(error instanceof HelpyApiError && error.status >= 400 && error.status < 500
        ? error.message : t('Couldn’t delete your account. Try again.'))
      finish()
      return
    }
    void releasePushRegistration().catch(() => undefined)
    await leaveAccount().catch(() => undefined)
    finish()
  }

  async function signOut() {
    if (!begin('sign-out')) return
    try {
      await Promise.allSettled([logout(), releasePushRegistration()])
      await leaveAccount()
    } catch {
      Alert.alert(t('Couldn’t sign out'), t('Try again'))
    } finally {
      finish()
    }
  }

  const displayName = profile && ((language === 'ar' && profile.nameAr) || profile.name)
  const confirmingAccountAction = panel === 'delete' || panel === 'sign-out'
  const sheetTitle = panel === 'edit' ? t('Edit profile') : panel === 'language' ? t('Language')
    : panel === 'delete' ? t('Delete your account?') : panel === 'sign-out' ? t('Sign out?') : undefined

  return <SafeAreaView style={[styles.screen, { direction }]} edges={['left', 'right']}>
    <BookingHeader title={t('Profile')} back={false}>
      {profile ? <View style={styles.hero}>
        <View style={styles.identity}>
          <View style={styles.identityRow}>
            <ProfileAvatar image={profile.image} name={displayName || ''} />
            <View style={styles.identityText}>
              <Text style={styles.name} numberOfLines={2}>{displayName || t('Helpy customer')}</Text>
              {profile.email ? <Text style={styles.email} numberOfLines={1}>{profile.email}</Text> : null}
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Edit profile')} onPress={openEditor}
            style={({ pressed }) => [styles.edit, pressed && styles.pressed]}>
            <Ionicons name="pencil-outline" color={colors.ink} size={16} accessible={false} />
            <Text style={styles.editText}>{t('Edit profile')}</Text>
          </Pressable>
        </View>
        {showHelper ? <Image source={require('../../../assets/helpy/helper-profile.png')}
          style={styles.helper} resizeMode="contain" accessible={false} /> : null}
      </View> : !state ? <View style={styles.heroLoading} accessible accessibilityRole="progressbar" accessibilityLabel={t('Loading profile')}>
        <View style={styles.avatarLoading} />
        <View style={styles.identityText}><View style={styles.nameLoading} /><View style={styles.emailLoading} /></View>
      </View> : null}
    </BookingHeader>

    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(66, bottom + 56) }]} showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.blue} />}>
      {profile ? <>
        {state && 'profile' in state && state.refreshFailed ? <Pressable accessibilityRole="button"
          onPress={() => void load(true)} style={styles.retryBanner}>
          <Text style={styles.copy}>{t('Couldn’t refresh your profile')}</Text><Text style={styles.link}>{t('Try again')}</Text>
        </Pressable> : null}
        <View style={styles.wallet}>
          <View style={styles.walletIcon}><Ionicons name="wallet-outline" size={22} color={colors.ink} accessible={false} /></View>
          <View style={styles.walletCopy}>
            <Text style={styles.walletLabel}>{t('Wallet balance')}</Text>
            <Text style={styles.amount}>QAR {profile.walletBalance.toFixed(2)}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Wallet history')} accessibilityHint={t('History')}
            onPress={() => router.push('/wallet-history')} style={({ pressed }) => [styles.history, pressed && styles.pressed]}>
            <Text style={styles.link}>{t('History')}</Text>
          </Pressable>
        </View>

        <Text accessibilityRole="header" style={styles.sectionTitle}>{t('Account')}</Text>
        <View style={accountStyles.group}>
          <AccountRow icon="heart-outline" label={t('Favorites')} onPress={() => router.push('/favorites')} />
          <View style={accountStyles.divider} />
          <AccountRow icon="location-outline" label={t('Saved locations')} onPress={() => router.push('/addresses')} />
          <View style={accountStyles.divider} />
          <AccountRow icon="notifications-outline" label={t('Notifications')} onPress={() => router.push('/notifications')} />
          <View style={accountStyles.divider} />
          <AccountRow icon="calendar-outline" label={t('My bookings')} onPress={() => router.navigate('/(tabs)/bookings')} />
        </View>
      </> : state && 'issue' in state ? <View style={styles.state}>
        {showHelper ? <Image source={require('../../../assets/helpy/helper-profile.png')}
          style={styles.guestHelper} resizeMode="contain" accessible={false} /> : null}
        <Text accessibilityRole="header" style={styles.stateTitle}>
          {t(state.issue === 'sign-in' ? 'Sign in to view your profile' : 'Couldn’t load your profile')}
        </Text>
        <BookingButton label={t(state.issue === 'sign-in' ? 'Sign in' : 'Try again')}
          onPress={() => state.issue === 'sign-in' ? router.push('/sign-in') : void load(true)} />
      </View> : <View style={styles.loadingCards} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.walletLoading} /><View style={styles.menuLoading} />
      </View>}

      {state ? <>
        <Text accessibilityRole="header" style={styles.sectionTitle}>{t('Preferences')}</Text>
        <View style={accountStyles.group}>
          <AccountRow icon="language-outline" label={t('Language')} value={t(language === 'ar' ? 'Arabic' : 'English')} onPress={() => openPanel('language')} />
          <View style={accountStyles.divider} />
          <AccountRow icon="help-circle-outline" label={t('Help & policies')} onPress={() => router.push('/account-help')} />
        </View>
      </> : null}

      {profile ? <View style={[accountStyles.group, styles.actions]}>
        <AccountRow icon="log-out-outline" label={t('Sign out')} disabled={Boolean(pending)} onPress={() => openPanel('sign-out')} />
        <View style={accountStyles.divider} />
        <AccountRow icon="trash-outline" label={t('Delete account')} destructive disabled={Boolean(pending)} onPress={() => openPanel('delete')} />
      </View> : null}
    </ScrollView>

    <BookingSheet title={sheetTitle} direction={direction} onClose={closePanel}
      footer={panel === 'edit' ? <BookingButton label={t(pending === 'save' ? 'Saving…' : 'Save changes')}
        disabled={Boolean(pending) || !draft} onPress={() => void save()} />
        : confirmingAccountAction ? <View style={styles.confirmationActions}>
          {panel === 'delete' ? <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(pending), busy: pending === 'delete' }}
            disabled={Boolean(pending)} onPress={() => void deleteAccount()}
            style={({ pressed }) => [ui.button, styles.confirmDelete, (pressed || pending) && styles.subdued]}>
            <Text style={[ui.buttonText, ui.center]}>{t(pending === 'delete' ? 'Deleting account…' : 'Delete account')}</Text>
          </Pressable> : <BookingButton label={t(pending === 'sign-out' ? 'Signing out…' : 'Sign out')}
            disabled={Boolean(pending)} onPress={() => void signOut()} />}
          <Pressable accessibilityRole="button" disabled={Boolean(pending)} onPress={closePanel}
            style={({ pressed }) => [styles.cancelAction, (pressed || pending) && styles.subdued]}>
            <Text style={styles.cancelLabel}>{t('Cancel')}</Text>
          </Pressable>
        </View> : undefined}>
      {panel === 'edit' && draft && profile ? <>
        <View style={styles.avatarEditor}>
          <ProfileAvatar image={draft.photo?.uri || profile.image} name={displayName || ''} />
          <Pressable accessibilityRole="button" disabled={Boolean(pending)} onPress={() => void pickPhoto()} style={styles.photoButton}>
            <Text style={styles.link}>{t('Change photo')}</Text>
          </Pressable>
        </View>
        <AccountField label={t('Name')} value={draft.name} onChangeText={value => edit('name', value)}
          editable={!pending} autoComplete="name" maxLength={255} />
        <AccountField label={t('Name in Arabic')} value={draft.nameAr} onChangeText={value => edit('nameAr', value)}
          editable={!pending} autoComplete="name" maxLength={255} />
        <AccountField label={t('Email')} value={draft.email} onChangeText={value => edit('email', value)}
          editable={!pending && !profile.email} autoComplete="email" keyboardType="email-address" autoCapitalize="none" maxLength={255} />
        <AccountField label={t('Phone number')} value={draft.phone} onChangeText={value => edit('phone', value)}
          editable={!pending && !profile.phone} autoComplete="tel" keyboardType="phone-pad" maxLength={16} />
        <AccountField label={t('About')} value={draft.about} onChangeText={value => edit('about', value)}
          editable={!pending} multiline maxLength={1000} />
      </> : null}
      {panel === 'language' ? <>
        {(['en', 'ar'] as const).map(option => <Pressable key={option} accessibilityRole="radio"
          accessibilityState={{ checked: option === language, disabled: Boolean(pending) }}
          disabled={Boolean(pending)} onPress={() => void switchLanguage(option)}
          style={[styles.languageOption, option === language && styles.languageSelected]}>
          <Text style={ui.label}>{option === 'ar' ? 'العربية' : 'English'}</Text>
          {option === language ? <Ionicons name="checkmark-circle" size={22} color={colors.blue} accessible={false} /> : null}
        </Pressable>)}
        {pending === 'switch' ? <Text accessibilityLiveRegion="polite" style={ui.copy}>{t('Saving language…')}</Text> : null}
      </> : null}
      {panel === 'delete' ? <Text style={ui.copy}>
        {t('This permanently deletes your customer account. You’ll be signed out on this device.')}
      </Text> : null}
      {panel === 'sign-out' ? <Text style={ui.copy}>{t('You can sign back in to view your account.')}</Text> : null}
      {formError ? <Text accessibilityRole="alert" style={accountStyles.error}>{formError}</Text> : null}
    </BookingSheet>
  </SafeAreaView>
}

function ProfileAvatar({ image, name }: { image: string; name: string }) {
  const [failed, setFailed] = useState('')
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  return <View style={styles.avatar}>
    {image && failed !== image
      ? <Image source={{ uri: image }} style={styles.avatarImage} onError={() => setFailed(image)} accessible={false} />
      : <Text style={styles.initials}>{initials || 'H'}</Text>}
  </View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { gap: space.md, padding: space.lg },
  hero: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 116 },
  identity: { flex: 1, minWidth: 0, gap: space.sm },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  identityText: { flex: 1, minWidth: 0, gap: space.xs },
  name: { color: colors.white, fontSize: 21, fontWeight: '800', letterSpacing: -0.3 },
  email: { color: '#edf4ff', fontSize: 13 },
  avatar: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  initials: { color: colors.blue, fontSize: 20, fontWeight: '800' },
  helper: { width: 100, height: 120, marginEnd: -space.xs },
  edit: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md,
    backgroundColor: colors.white, borderRadius: radius.pill, minHeight: touch.min },
  editText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  heroLoading: { minHeight: 112, flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatarLoading: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#ffffff49' },
  nameLoading: { height: 17, width: '56%', borderRadius: radius.sm, backgroundColor: '#ffffff55' },
  emailLoading: { height: 12, width: '42%', borderRadius: radius.sm, backgroundColor: '#ffffff37' },
  wallet: { minHeight: 80, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md,
    borderRadius: radius.xl, backgroundColor: bookingColors.surface },
  walletIcon: { backgroundColor: colors.white, width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  walletCopy: { flex: 1, gap: 2 },
  walletLabel: { color: bookingColors.copy, fontSize: 13, fontWeight: '600' },
  amount: { color: colors.ink, fontSize: 23, fontWeight: '800', fontVariant: ['tabular-nums'] },
  sectionTitle: { color: colors.ink, fontSize: 18, fontWeight: '800', marginTop: space.sm },
  history: { minHeight: touch.min, paddingHorizontal: space.md, backgroundColor: colors.white, borderRadius: radius.pill,
    alignItems: 'center', justifyContent: 'center' },
  actions: { marginTop: space.xs },
  avatarEditor: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.xs },
  photoButton: { minHeight: touch.min, justifyContent: 'center', paddingHorizontal: space.sm },
  languageOption: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderRadius: radius.md, paddingHorizontal: space.md, backgroundColor: colors.imageFallback },
  languageSelected: { backgroundColor: colors.categoryTint },
  confirmationActions: { gap: space.xs },
  confirmDelete: { backgroundColor: '#a52c48' },
  cancelAction: { minHeight: touch.min, alignItems: 'center', justifyContent: 'center' },
  cancelLabel: { color: bookingColors.copy, fontSize: 15, fontWeight: '700' },
  subdued: { opacity: 0.55 },
  state: { gap: space.lg, paddingTop: space.xl },
  stateTitle: { color: colors.ink, fontSize: 21, fontWeight: '800', textAlign: 'center' },
  guestHelper: { width: 108, height: 130, alignSelf: 'center' },
  retryBanner: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.sm,
    minHeight: touch.min, alignItems: 'center', padding: space.sm, borderRadius: radius.md, backgroundColor: colors.imageFallback },
  copy: { color: bookingColors.copy, fontSize: 14 },
  link: { color: colors.blue, fontWeight: '700' },
  loadingCards: { gap: space.lg },
  walletLoading: { height: 80, borderRadius: radius.xl, backgroundColor: colors.skeleton },
  menuLoading: { height: 186, borderRadius: radius.xl, backgroundColor: colors.skeleton },
  pressed: { opacity: 0.72 },
})
