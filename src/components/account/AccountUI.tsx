import { Ionicons } from '@expo/vector-icons'
import type { ComponentProps, ReactNode } from 'react'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAppLanguage } from '../../lib/app-language'
import { colors, radius, space } from '../../lib/theme'
import { BookingButton, BookingHeader, type Icon, ui } from '../booking/BookingUI'

export function AccountPage({ title, children, refreshing = false, onRefresh }: {
  title: string; children: ReactNode; refreshing?: boolean; onRefresh?: () => void
}) {
  const { bottom } = useSafeAreaInsets()
  const { direction, rtl } = useAppLanguage()
  return <View style={[styles.page, { direction }]}>
    <BookingHeader title={title} rtl={rtl} />
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.content, { paddingBottom: bottom + space.xxxl }]}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blue} /> : undefined}>
      {children}
    </ScrollView>
  </View>
}

export function AccountRow({ icon, label, value, disabled, destructive, onPress }: {
  icon: Icon; label: string; value?: string; disabled?: boolean; destructive?: boolean; onPress: () => void
}) {
  const { rtl } = useAppLanguage()
  return <Pressable accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.row, pressed && styles.rowPressed, disabled && styles.rowDisabled]}>
    <View style={[styles.icon, destructive && styles.destructiveIcon]}>
      <Ionicons name={icon} size={21} color={destructive ? '#a52c48' : colors.blue} accessible={false} />
    </View>
    <Text style={[styles.rowLabel, destructive && styles.destructiveLabel]}>{label}</Text>
    {value ? <Text numberOfLines={1} style={styles.rowValue}>{value}</Text> : null}
    <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={17} color={colors.muted} accessible={false} />
  </Pressable>
}

export function AccountNotice({ icon, title, detail, action, onPress }: {
  icon: Icon; title: string; detail?: string; action?: string; onPress?: () => void
}) {
  return <View style={styles.notice}>
    <View style={styles.noticeIcon}><Ionicons name={icon} size={25} color={colors.blue} accessible={false} /></View>
    <Text accessibilityRole="header" style={styles.noticeTitle}>{title}</Text>
    {detail ? <Text style={styles.noticeDetail}>{detail}</Text> : null}
    {action && onPress ? <View style={styles.noticeAction}><BookingButton label={action} onPress={onPress} /></View> : null}
  </View>
}

export function AccountLoading() {
  const { t } = useAppLanguage()
  return <ActivityIndicator accessibilityLabel={t('Loading')} color={colors.blue} style={styles.loading} />
}

export function AccountField({ label, ...props }: { label: string } & ComponentProps<typeof TextInput>) {
  return <View style={styles.field}>
    <Text style={ui.label}>{label}</Text>
    <TextInput {...props} accessibilityLabel={label} style={[styles.input, props.multiline && styles.textarea,
      props.editable === false && styles.readOnly, props.style]} />
  </View>
}

export const accountStyles = StyleSheet.create({
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  group: { backgroundColor: colors.white, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider,
    borderRadius: radius.lg, overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.sheetDivider, marginHorizontal: space.md },
  error: { color: '#a52c48', fontSize: 14, lineHeight: 20 },
})

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.white },
  content: { gap: space.md, padding: space.lg },
  row: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  rowPressed: { backgroundColor: colors.imageFallback },
  rowDisabled: { opacity: 0.55 },
  icon: { width: 38, height: 38, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.imageFallback },
  destructiveIcon: { backgroundColor: '#fce9ee' },
  rowLabel: { flex: 1, color: colors.ink, fontSize: 16, fontWeight: '700' },
  destructiveLabel: { color: '#a52c48' },
  rowValue: { maxWidth: '38%', color: colors.muted, fontSize: 14 },
  notice: { alignItems: 'center', gap: space.sm, padding: space.xl, paddingVertical: space.xxxl },
  noticeIcon: { height: 54, width: 54, borderRadius: 19, backgroundColor: colors.imageFallback, alignItems: 'center', justifyContent: 'center' },
  noticeTitle: { color: colors.ink, fontSize: 19, lineHeight: 25, fontWeight: '800', textAlign: 'center' },
  noticeDetail: { color: colors.muted, textAlign: 'center', lineHeight: 21 },
  noticeAction: { alignSelf: 'stretch', marginTop: space.sm },
  loading: { marginTop: space.xxxl },
  field: { gap: space.xs },
  input: { minHeight: 48, color: colors.ink, fontSize: 16, backgroundColor: colors.background,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider, borderRadius: radius.md,
    paddingHorizontal: space.md, paddingVertical: space.sm, textAlign: 'auto' },
  readOnly: { color: colors.muted },
  textarea: { minHeight: 90, textAlignVertical: 'top' },
})
