import { Ionicons } from '@expo/vector-icons'
import { router, useNavigation } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState, type ReactNode } from 'react'
import {
  ActivityIndicator, Alert, Animated, Easing, Image, Keyboard, KeyboardAvoidingView, Platform,
  Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native'
import type { ImageSourcePropType, KeyboardEvent } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { saveAppLanguage, useAppLanguage } from '../../lib/app-language'
import { colors } from '../../lib/theme'
import { useReducedMotion } from './useReducedMotion'

export const authBlue = colors.blue
export const authInk = '#15171c'
export const authTransitionDuration = 260

export function WhiteMark() {
  return <Image accessible={false} source={require('../../../assets/helpy/splash-mark.png')}
    style={styles.mark} resizeMode="contain" resizeMethod="scale" />
}

export function AuthBackdrop() {
  return <View style={styles.arc} pointerEvents="none" />
}

export function AuthPanel({ title, illustration, children, footer, busy = false, tallForm = false, languageButton = false }: {
  title: string; illustration: ImageSourcePropType; children: ReactNode; footer: ReactNode; busy?: boolean; tallForm?: boolean; languageButton?: boolean
}) {
  const insets = useSafeAreaInsets()
  const { language, t, direction, rtl } = useAppLanguage()
  const navigation = useNavigation()
  const { width, height, fontScale } = useWindowDimensions()
  const reducedMotion = useReducedMotion()
  const [keyboardOpen, setKeyboardOpen] = useState(() => Keyboard.isVisible?.() ?? false)
  const [switching, setSwitching] = useState(false)
  const [entrance] = useState(() => new Animated.Value(0))
  const artworkScale = tallForm ? 0.88 : 1
  const artWidth = Math.min(320, width * 0.71, height * 0.42) * artworkScale
  const artStage = Math.min(264, width * 0.68, height * 0.32) * artworkScale
  const compactArtWidth = Math.min(width * 0.23, 92) / Math.max(1, fontScale)
  const helperWidth = keyboardOpen ? compactArtWidth : artWidth
  const helperHeight = helperWidth * 1.2

  useEffect(() => {
    if (reducedMotion) {
      entrance.setValue(1)
      return
    }
    const animation = Animated.timing(entrance, {
      toValue: 1,
      duration: authTransitionDuration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    })
    animation.start()
    return () => animation.stop()
  }, [entrance, reducedMotion])

  useEffect(() => {
    const ios = Platform.OS === 'ios'
    const update = (event: KeyboardEvent, visible: boolean) => {
      if (!navigation.isFocused()) return
      if (ios && !reducedMotion) Keyboard.scheduleLayoutAnimation(event)
      setKeyboardOpen(visible)
    }
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', event => update(event, true))
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', event => update(event, false))
    const focus = navigation.addListener('focus', () => setKeyboardOpen(Keyboard.isVisible?.() ?? false))
    const blur = navigation.addListener('blur', () => Keyboard.dismiss())
    return () => {
      show.remove()
      hide.remove()
      focus()
      blur()
    }
  }, [navigation, reducedMotion])

  async function toggleLanguage() {
    setSwitching(true)
    try {
      await saveAppLanguage(language === 'ar' ? 'en' : 'ar')
    } catch {
      Alert.alert(t('Couldn’t change your language. Try again.'))
    } finally {
      setSwitching(false)
    }
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { direction }]}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.keyboardFrame} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <ScrollView
          style={styles.scrollFrame}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          automaticallyAdjustContentInsets={false}
          contentContainerStyle={styles.scroll}
        >
          <View style={styles.hero}>
            {!keyboardOpen && <AuthBackdrop />}
            <View style={styles.bar}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Go back')} disabled={busy}
                onPress={() => {
                  Keyboard.dismiss()
                  if (router.canGoBack()) router.back()
                  else router.replace('/welcome')
                }} style={styles.back}>
                <Ionicons name={rtl ? 'arrow-forward' : 'arrow-back'} size={28} color="#fff" />
              </Pressable>
              <View style={styles.barActions}>
                <WhiteMark />
                {languageButton ? <Pressable accessibilityRole="button" accessibilityLabel={language === 'ar' ? 'English' : 'العربية'}
                  accessibilityState={{ disabled: busy || switching, busy: switching }} disabled={busy || switching}
                  onPress={() => void toggleLanguage()} style={({ pressed }) => [styles.languageButton, pressed && styles.dim]}>
                  <Text style={styles.languageLabel}>{language === 'ar' ? 'EN' : 'AR'}</Text>
                </Pressable> : null}
              </View>
            </View>
            <View style={keyboardOpen && [styles.compactHero, { paddingEnd: compactArtWidth + 12 }]}>
              <Text accessibilityRole="header" style={[styles.heading, rtl && styles.rtlHeading, keyboardOpen && styles.compactHeading]}>{t(title)}</Text>
              {!keyboardOpen && <View style={{ height: artStage }} />}
              <Animated.Image
                accessible={false}
                source={illustration}
                resizeMode="contain"
                style={[styles.helper, {
                  width: helperWidth,
                  height: helperHeight,
                  end: keyboardOpen ? 0 : -6,
                  bottom: keyboardOpen ? -8 : artStage - helperHeight + 9,
                }, !reducedMotion && {
                  opacity: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }),
                  transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) }],
                }]}
              />
            </View>
          </View>
          <View style={[styles.panel, { paddingBottom: Math.max(18, insets.bottom) }]}>
            <Animated.View style={[styles.form, !reducedMotion && {
              opacity: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }),
              transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
            }]}>
              <View style={styles.fields}>{children}</View>
              <View style={styles.footer}>{footer}</View>
            </Animated.View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

export function AuthButton({ label, onPress, busy = false, disabled = false, outline = false, neutral = false, children }: {
  label: string; onPress?: () => void; busy?: boolean; disabled?: boolean;
  outline?: boolean; neutral?: boolean; children?: ReactNode
}) {
  const { t } = useAppLanguage()
  const inactive = !onPress || disabled || busy
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(label)}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        outline && styles.outline,
        neutral && styles.neutral,
        (disabled || pressed) && styles.dim,
      ]}
    >
      {busy
        ? <ActivityIndicator color={outline || neutral ? authBlue : '#fff'} />
        : <>{children}<Text style={[styles.buttonText, outline && styles.outlineText, neutral && styles.neutralText]}>{t(label)}</Text></>}
    </Pressable>
  )
}

export const authForm = StyleSheet.create({
  label: { color: authInk, fontSize: 16, fontWeight: '700' },
  input: { backgroundColor: '#fff', borderColor: '#a9afb9', borderRadius: 12, borderWidth: 1, minHeight: 50, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: authInk },
  field: { gap: 8 },
  help: { color: '#535965', fontSize: 14, lineHeight: 20 },
  switch: { color: authInk, textAlign: 'center', fontSize: 14 },
  link: { color: '#0054db', fontWeight: '700' },
})

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: authBlue },
  keyboardFrame: { flex: 1, backgroundColor: '#fff' },
  scrollFrame: { backgroundColor: authBlue },
  scroll: { flexGrow: 1 },
  hero: { width: '100%', maxWidth: 560, alignSelf: 'center', overflow: 'hidden', paddingHorizontal: 22 },
  arc: { position: 'absolute', bottom: -270, right: -192, width: 700, height: 560, borderRadius: 350, backgroundColor: '#0059ef', transform: [{ rotate: '-18deg' }] },
  helper: { position: 'absolute' },
  compactHero: { minHeight: 92, justifyContent: 'center', paddingBottom: 16 },
  bar: { minHeight: 54, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  barActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  languageButton: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center', backgroundColor: '#ffffff24', borderRadius: 22 },
  languageLabel: { color: '#fff', fontSize: 14, fontWeight: '800' },
  back: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  mark: { width: 56, height: 34 },
  heading: { color: '#fff', fontSize: 42, lineHeight: 47, fontWeight: '900', letterSpacing: -1.1, marginTop: 8 },
  rtlHeading: { letterSpacing: 0 },
  compactHeading: { fontSize: 30, lineHeight: 34, marginTop: 0 },
  panel: { backgroundColor: '#fff', borderTopLeftRadius: 27, borderTopRightRadius: 27, flexGrow: 1, marginTop: -18, paddingHorizontal: 20, paddingTop: 24 },
  form: { flexGrow: 1 },
  fields: { width: '100%', maxWidth: 520, alignSelf: 'center', gap: 20 },
  footer: { width: '100%', maxWidth: 520, alignSelf: 'center', marginTop: 'auto', paddingTop: 28, gap: 13 },
  button: { minHeight: 48, borderRadius: 26, backgroundColor: authBlue, borderColor: authBlue, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 16, gap: 10 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '800', textAlign: 'center' },
  outline: { backgroundColor: '#fff', borderWidth: 1.5 },
  outlineText: { color: '#0054db' },
  neutral: { backgroundColor: '#fff', borderColor: '#abadb3', borderWidth: 1 },
  neutralText: { color: authInk, fontWeight: '700', fontSize: 16 },
  dim: { opacity: 0.55 },
})
