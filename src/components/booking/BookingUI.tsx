import { Ionicons } from '@expo/vector-icons'
import { router, useIsFocused } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useState, type ReactNode } from 'react'
import { Image, Pressable, StyleSheet, Text, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAppLanguage } from '../../lib/app-language'
import { colors, radius, space } from '../../lib/theme'

export const bookingColors = { ...colors, surface: '#f4f1ec', copy: '#52617c', amber: '#fff0d7' }
export type Icon = keyof typeof Ionicons.glyphMap

export function goBack() {
  if (router.canGoBack()) router.back()
  else router.replace('/(tabs)')
}

export function BookingHeader({ title, back = goBack, joinsHero, children, insetTop = true, statusBarStyle = 'light', rtl }: {
  title: string; back?: (() => void) | false; joinsHero?: boolean; children?: ReactNode
  insetTop?: boolean; statusBarStyle?: 'light' | 'dark'; rtl?: boolean
}) {
  const focused = useIsFocused()
  const { t, rtl: appRtl } = useAppLanguage()
  return <SafeAreaView edges={insetTop ? ['top'] : []} style={[ui.header, !joinsHero && ui.roundedHeader]}>
    {focused ? <StatusBar style={statusBarStyle} /> : null}
    <View style={ui.headerRow}>
      {back ? <RoundButton icon={(rtl ?? appRtl) ? 'arrow-forward' : 'arrow-back'} label={t('Go back')} onPress={back} white /> : null}
      <Text accessibilityRole="header" style={[ui.headerTitle, !back && ui.largeHeaderTitle]}>{t(title)}</Text>
    </View>
    {children}
  </SafeAreaView>
}

export function RoundButton({ icon, label, onPress, disabled = false, white = false }: {
  icon: Icon; label: string; onPress: () => void; disabled?: boolean; white?: boolean
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
    disabled={disabled} onPress={onPress}
    style={({ pressed }) => [ui.round, white && ui.roundWhite, (pressed || disabled) && ui.pressed]}>
    <Ionicons name={icon} size={21} color={colors.ink} accessible={false} />
  </Pressable>
}

export function BookingButton({ label, amount, disabled, outline, onPress, indicator }: {
  label: string; amount?: string; disabled?: boolean; outline?: boolean; onPress: () => void; indicator?: string
}) {
  const { t } = useAppLanguage()
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }}
    accessibilityValue={indicator ? { text: indicator } : undefined}
    disabled={disabled} onPress={onPress}
    style={({ pressed }) => [ui.button, outline && ui.outline, disabled && ui.disabled, pressed && ui.pressed]}>
    <Text style={[ui.buttonText, !amount && ui.center, outline && ui.outlineText, disabled && ui.disabledText]}>{t(label)}</Text>
    {amount ? <Text style={[ui.buttonText, ui.buttonAmount, disabled && ui.disabledText]}>{amount}</Text> : null}
    {indicator ? <View style={ui.buttonIndicator} /> : null}
  </Pressable>
}

export function BookingFooter({ children }: { children: ReactNode }) {
  const { bottom } = useSafeAreaInsets()
  return <View style={[ui.footer, { paddingBottom: Math.max(bottom, space.md) }]}>{children}</View>
}

export function BookingImage({ uri, style, onError, placeholder = false }: {
  uri?: string; style: StyleProp<ImageStyle & ViewStyle>; onError?: () => void; placeholder?: boolean
}) {
  const [failed, setFailed] = useState('')
  if (!uri || uri === failed) return placeholder
    ? <View accessible={false} style={[ui.imagePlaceholder, style]}>
      <Ionicons name="image-outline" size={19} color={bookingColors.copy} />
    </View>
    : null
  return <Image source={{ uri }} accessible={false} style={style} resizeMode="cover"
    onError={() => { setFailed(uri); onError?.() }} />
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { padding: space.lg, gap: space.lg },
  header: { backgroundColor: colors.blue, paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
  roundedHeader: { borderBottomStartRadius: radius.xxl, borderBottomEndRadius: radius.xxl },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: space.sm },
  headerTitle: { fontSize: 26, fontWeight: '800', color: colors.white, flex: 1, letterSpacing: -0.5 },
  largeHeaderTitle: { fontSize: 34 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: bookingColors.surface, alignItems: 'center', justifyContent: 'center' },
  roundWhite: { backgroundColor: colors.white },
  title: { color: colors.ink, fontSize: 23, fontWeight: '800', letterSpacing: -0.4 },
  label: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  copy: { color: bookingColors.copy, fontSize: 15, lineHeight: 22 },
  link: { color: colors.blue, fontSize: 15, fontWeight: '700' },
  linkButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.sheetDivider },
  imagePlaceholder: { backgroundColor: colors.imageFallback, alignItems: 'center', justifyContent: 'center' },
  footer: { backgroundColor: colors.white, paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider },
  button: { minHeight: 52, paddingVertical: space.sm, paddingHorizontal: space.lg, borderRadius: radius.circle, backgroundColor: colors.blue, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  buttonText: { color: colors.white, fontSize: 16, fontWeight: '800', flexShrink: 1 },
  buttonAmount: { flexShrink: 0, fontVariant: ['tabular-nums'] },
  buttonIndicator: { position: 'absolute', end: space.lg, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.white },
  center: { flex: 1, textAlign: 'center' },
  outline: { backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.blue },
  outlineText: { color: colors.blue },
  disabled: { backgroundColor: '#e5e8ee', borderColor: '#e5e8ee' },
  disabledText: { color: '#566279' },
  pressed: { opacity: 0.7 },
})
