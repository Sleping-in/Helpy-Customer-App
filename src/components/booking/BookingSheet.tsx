import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAppLanguage } from '../../lib/app-language'
import { colors, radius, space } from '../../lib/theme'
import { BottomSheet } from '../BottomSheet'
import { RoundButton, ui } from './BookingUI'

export function BookingSheet({ title, titleIcon, onClose, onDismiss, children, footer, direction }: {
  title?: string
  titleIcon?: ReactNode
  onClose: () => void
  onDismiss?: () => void
  children: ReactNode
  footer?: ReactNode
  direction?: ViewStyle['direction']
}) {
  const { bottom } = useSafeAreaInsets()
  const { t, direction: appDirection } = useAppLanguage()

  return <BottomSheet visible={Boolean(title)} onClose={onClose} onDismiss={onDismiss} keyboard
    style={[styles.sheet, { direction: direction ?? appDirection, paddingBottom: Math.max(bottom, space.lg) }]}>
    <View style={styles.heading}>
      {titleIcon ? <View accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">{titleIcon}</View> : null}
      <Text accessibilityRole="header" style={[ui.title, styles.title]}>{title ? t(title) : ''}</Text>
      <RoundButton icon="close" label={t('Close')} onPress={onClose} />
    </View>
    <ScrollView bounces={false} keyboardShouldPersistTaps="handled">
      <View style={styles.body}>{children}</View>
    </ScrollView>
    {footer ? <View style={styles.footer}>{footer}</View> : null}
  </BottomSheet>
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: colors.white, borderTopStartRadius: radius.xxl, borderTopEndRadius: radius.xxl, maxHeight: '86%' },
  heading: { paddingHorizontal: space.xl, paddingTop: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1, fontSize: 25 },
  body: { padding: space.xl, gap: space.md },
  footer: { paddingHorizontal: space.xl, paddingTop: space.xs },
})
