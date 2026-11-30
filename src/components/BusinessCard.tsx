import { useAppLanguage } from '../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { Link } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { HomeBusiness } from '../lib/helpy-api'
import { colors, radius, space, touch } from '../lib/theme'
import { useReducedMotion } from './auth/useReducedMotion'
import { BusinessLogo } from './BusinessLogo'

type Props = {
  business: HomeBusiness
  detail?: string
  distanceKm?: number
  zoomOnOpen?: boolean
  onSave?: () => void
  saved?: boolean
}

export function BusinessCard({ business, detail, distanceKm, zoomOnOpen = false, onSave, saved = false }: Props) {
  const { t, rtl } = useAppLanguage()
  const reduceMotion = useReducedMotion()
  const zoom = zoomOnOpen && !reduceMotion
  const subtitle = detail ?? (business.category === t('Services') ? undefined : business.category)
  const rating = business.rating > 0 ? business.rating.toFixed(1) : undefined
  const distance = distanceKm === undefined ? undefined : `${distanceKm.toFixed(distanceKm < 10 ? 1 : 0)} km`
  const spokenDetails = [subtitle, rating ? t('Rated {rating} out of 5', { rating }) : undefined, distance].filter(Boolean).join(', ')
  const card = <View collapsable={false} style={StyleSheet.flatten([
    styles.card, onSave && styles.withSave,
  ])}>
    <BusinessLogo name={business.name} uri={business.image} photo={business.coverImage} size={48} />
    <View style={styles.copy}>
      <Text numberOfLines={2} style={styles.name}>{business.name}</Text>
      {subtitle ? <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text> : null}
      {rating || distance ? <View style={styles.meta}>
        {rating ? <View style={styles.metaItem}>
          <Ionicons name="star" size={12} color={colors.star} /><Text style={styles.subtitle}>{rating}</Text>
        </View> : null}
        {distance ? <Text style={styles.subtitle}>{distance}</Text> : null}
      </View> : null}
    </View>
    {!onSave ? <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={17} color={colors.muted} /> : null}
  </View>

  return <View style={styles.row}>
    <Link href={{ pathname: '/business-detail', params: { vendorId: String(business.id), ...(zoom && { entry: 'home-card' }) } }} asChild push>
      <Pressable accessibilityRole="button" accessibilityLabel={t('View {provider}', { provider: business.name })}
        accessibilityValue={spokenDetails ? { text: spokenDetails } : undefined}>
        {zoom ? <Link.AppleZoom>{card}</Link.AppleZoom> : card}
      </Pressable>
    </Link>
    {onSave ? <Pressable accessibilityRole="button" accessibilityLabel={saved ? t('Remove {provider} from saved', { provider: business.name }) : t('Save {provider}', { provider: business.name })}
      accessibilityState={{ selected: saved }} onPress={onSave}
      style={({ pressed }) => [styles.save, pressed && styles.pressed]}>
      <Ionicons name={saved ? 'heart' : 'heart-outline'} size={20} color={saved ? colors.heart : colors.muted} />
    </Pressable> : null}
  </View>
}

const styles = StyleSheet.create({
  row: { width: '100%', position: 'relative' },
  card: { minHeight: 75, alignItems: 'center', flexDirection: 'row', gap: space.md, padding: space.md,
    backgroundColor: colors.white, borderColor: colors.sheetDivider, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg },
  withSave: { paddingEnd: touch.min + space.sm },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  name: { color: colors.ink, fontSize: 16, lineHeight: 20, fontWeight: '700' },
  subtitle: { color: colors.muted, fontSize: 12, lineHeight: 16 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  save: { position: 'absolute', end: 3, top: '50%', marginTop: -touch.min / 2,
    width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.68 },
})
