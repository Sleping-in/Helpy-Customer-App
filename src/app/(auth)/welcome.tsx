import { useAppLanguage } from '../../lib/app-language'
import { AppleAuthenticationButton, AppleAuthenticationButtonStyle, AppleAuthenticationButtonType, isAvailableAsync } from 'expo-apple-authentication'
import { File, Paths } from 'expo-file-system'
import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { Image, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { AuthErrorNotice } from '../../components/auth/AuthFeedback'
import { AuthBackdrop, AuthButton, WhiteMark, authBlue } from '../../components/auth/AuthPanel'
import { useAuthState } from '../../components/auth/AuthState'
import { useAuthAction } from '../../components/auth/useAuthAction'
import { activateAuthSession, contactDetailsRequired, socialSignIn } from '../../lib/helpy-auth'
import { appleIdentity } from '../../lib/social-native'

const welcomeArtwork: ImageSourcePropType = require('../../../assets/helpy/welcome-helper.png')

function welcomeArtworkSource(): ImageSourcePropType {
  if (Platform.OS === 'ios') {
    const artwork = new File(Paths.bundle, 'assets', 'assets', 'helpy', 'welcome-helper.png')
    if (artwork.exists) return { uri: artwork.uri }
  }
  return welcomeArtwork
}

export default function WelcomeScreen() {
  const { t, direction } = useAppLanguage()
  const { width, height } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  const artWidth = Math.min(410, width * 0.86, height * 0.36)
  const [helperSource] = useState(welcomeArtworkSource)
  const { setAttempt, setSocialSession } = useAuthState()
  const { busy, notice, run } = useAuthAction()
  const [appleAvailable, setAppleAvailable] = useState(false)

  useEffect(() => {
    if (Platform.OS !== 'ios') return
    let mounted = true
    void isAvailableAsync().then(available => {
      if (mounted) setAppleAvailable(available)
    }).catch(() => undefined)
    return () => { mounted = false }
  }, [])

  function continueWithApple() {
    void run('apple', async () => {
      const identity = await appleIdentity()
      if (!identity) return

      const session = await socialSignIn('apple', identity.token, identity.email, identity.name)
      setAttempt(null)
      if (contactDetailsRequired(session)) {
        setSocialSession(session)
        router.push('/complete-profile')
        return
      }

      await activateAuthSession(session)
      setSocialSession(null)
      router.dismissTo('/home')
    })
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { direction }]}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <AuthBackdrop />
          <View style={styles.brand}><WhiteMark /></View>
          <Text accessibilityRole="header" style={styles.title}>{t('Welcome to')}{'\n'}Helpy</Text>
          <Image accessible={false} source={helperSource}
            style={[styles.helper, { width: artWidth, height: artWidth * 1.25 }]} resizeMode="contain" />
        </View>
        <View style={[styles.panel, { paddingBottom: Math.max(15, bottom) }]}>
          <View style={styles.actions}>
            <AuthButton label={t('Sign in')} disabled={busy} onPress={() => router.push('/sign-in')} />
            <AuthButton label={t('Create an account')} disabled={busy} outline onPress={() => router.push('/sign-up')} />
            {Platform.OS !== 'android' ? <>
              <View style={styles.divider}>
                <View style={styles.line} /><Text style={styles.or}>{t('or')}</Text><View style={styles.line} />
              </View>
              {appleAvailable && (busy
                ? <AuthButton label={t('Continue with Apple')} neutral busy />
                : <AppleAuthenticationButton
                  buttonType={AppleAuthenticationButtonType.CONTINUE}
                  buttonStyle={AppleAuthenticationButtonStyle.WHITE_OUTLINE}
                  cornerRadius={24}
                  style={styles.appleButton}
                  onPress={continueWithApple} />)}
              <AuthButton label={t('Continue with Google')} neutral>
                <View accessible={false} style={styles.googleIcon}>
                  <Image source={require('../../../assets/helpy/google-sign-in.png')} style={styles.googleImage} />
                </View>
              </AuthButton>
            </> : null}
            <AuthErrorNotice notice={notice} onRetry={continueWithApple} />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: authBlue },
  scroll: { flexGrow: 1 },
  hero: { flexGrow: 1, minHeight: 318, overflow: 'hidden', paddingHorizontal: 22, width: '100%', maxWidth: 560, alignSelf: 'center' },
  helper: { alignSelf: 'flex-end', marginTop: 'auto', marginBottom: -22, marginEnd: -25 },
  brand: { alignItems: 'flex-end', marginTop: 4 },
  title: { color: '#fff', fontSize: 42, lineHeight: 47, fontWeight: '900', letterSpacing: -1.1, marginTop: 8 },
  panel: { backgroundColor: '#fff', borderTopLeftRadius: 27, borderTopRightRadius: 27, marginTop: -18, paddingHorizontal: 20, paddingTop: 21 },
  actions: { gap: 9, width: '100%', maxWidth: 500, alignSelf: 'center' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  line: { flex: 1, backgroundColor: '#d6d9df', height: StyleSheet.hairlineWidth },
  or: { color: '#565c65', fontWeight: '600' },
  appleButton: { width: '100%', height: 48 },
  googleIcon: { width: 22, height: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  googleImage: { width: 57, height: 57 },
})
