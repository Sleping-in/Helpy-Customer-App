import { Ionicons } from '@expo/vector-icons'
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { useAppLanguage } from '../lib/app-language'
import type { HomeService } from '../lib/helpy-api'
import { colors, radius, space } from '../lib/theme'

const serviceTypes = {
  1: { label: 'At the provider', icon: 'storefront-outline' },
  2: { label: 'Digital', icon: 'laptop-outline' },
  3: { label: 'At your doorstep', icon: 'home-outline' },
} as const

export function serviceTypeLabel(bookingTypeId: HomeService['bookingTypeId']) {
  return bookingTypeId ? serviceTypes[bookingTypeId]?.label : undefined
}

export function ServiceTypeTag({ bookingTypeId, style }: {
  bookingTypeId: HomeService['bookingTypeId']
  style?: StyleProp<ViewStyle>
}) {
  const { t } = useAppLanguage()
  const type = bookingTypeId ? serviceTypes[bookingTypeId] : undefined
  if (!type) return null

  return <View style={[styles.tag, style]}>
    <Ionicons name={type.icon} size={13} color={colors.categoryLabel} accessible={false} />
    <Text style={styles.label}>{t(type.label)}</Text>
  </View>
}

const styles = StyleSheet.create({
  tag: {
    alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: space.xs,
    paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.tagBackground,
  },
  label: { color: colors.categoryLabel, fontSize: 11, fontWeight: '700', flexShrink: 1 },
})
