import { useAppLanguage } from '../lib/app-language'
import { useState } from 'react'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { money } from '../lib/booking'
import type { HomeDeal, HomeService } from '../lib/helpy-api'
import { colors, radius, space } from '../lib/theme'
import { ServiceTypeTag, serviceTypeLabel } from './ServiceTypeTag'

export const catalogImageAspectRatio = 1.3

export function ServiceListingCard({ service, onPress, width, deal, catalog = false }: {
  service: HomeService
  onPress: () => void
  width?: number
  deal?: HomeDeal
  catalog?: boolean
}) {
  const { t } = useAppLanguage()
  const [failed, setFailed] = useState('')
  const tileWidth = width ?? (deal ? 176 : undefined)
  const price = deal?.price ?? service.price
  const priceLabel = price > 0 ? `${deal?.variesByBranch ? 'From ' : ''}${money(price)}` : 'Price on request'
  const typeLabel = serviceTypeLabel(service.bookingTypeId)
  const initials = service.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()

  return <Pressable accessibilityRole="button"
    accessibilityLabel={[service.name, service.provider, typeLabel && t(typeLabel), priceLabel].filter(Boolean).join(', ')}
    onPress={onPress} style={({ pressed }) => [styles.card, tileWidth ? { width: tileWidth } : styles.row, pressed && styles.pressed]}>
    <View style={[styles.imageWrap, tileWidth ? styles.tileImage : undefined, catalog && styles.catalogImage, deal && styles.dealImage]}>
      {service.image && failed !== service.image ? <Image source={{ uri: service.image }} style={styles.image}
        resizeMode={catalog ? 'contain' : 'cover'} accessible={false} onError={() => setFailed(service.image)} />
        : <View style={styles.fallback}><Text style={styles.initials}>{initials}</Text></View>}
    </View>
    <View style={styles.body}>
      <Text numberOfLines={catalog ? 3 : 2} style={[styles.name, width && !catalog ? styles.featuredName : undefined]}>{service.name}</Text>
      <Text numberOfLines={1} style={styles.provider}>{service.provider}</Text>
      <ServiceTypeTag bookingTypeId={service.bookingTypeId} style={styles.serviceType} />
      <View style={[styles.meta, catalog && styles.catalogMeta]}>
        <Text style={[styles.price, deal && styles.dealPrice]}>{priceLabel}</Text>
        {deal ? <Text accessibilityLabel={t('Regular price {price}', { price: money(deal.originalPrice) })} style={styles.originalPrice}>{money(deal.originalPrice)}</Text> : null}
      </View>
    </View>
  </Pressable>
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: colors.sheetDivider, borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { width: '100%', alignItems: 'center', padding: space.sm, flexDirection: 'row' },
  pressed: { opacity: 0.84 },
  imageWrap: { backgroundColor: colors.serviceImageBackground, height: 76, width: 76, borderRadius: radius.md, overflow: 'hidden' },
  tileImage: { height: undefined, width: '100%', aspectRatio: 1.7, borderRadius: 0 },
  catalogImage: { aspectRatio: catalogImageAspectRatio, padding: space.sm, backgroundColor: '#f4f1ec' },
  dealImage: { height: 94, aspectRatio: undefined },
  image: { height: '100%', width: '100%' },
  fallback: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  initials: { color: colors.blue, fontSize: 18, fontWeight: '800' },
  body: { flex: 1, minWidth: 0, padding: space.md, gap: 2 },
  name: { color: colors.ink, fontSize: 15, fontWeight: '800', lineHeight: 20 },
  featuredName: { minHeight: 40 },
  provider: { color: colors.muted, fontSize: 12, fontWeight: '600', lineHeight: 17 },
  serviceType: { marginTop: space.xs },
  meta: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xs },
  catalogMeta: { marginTop: 'auto', paddingTop: space.sm },
  price: { color: colors.ink, fontSize: 14, fontWeight: '800', lineHeight: 18 },
  dealPrice: { color: colors.blue },
  originalPrice: { color: colors.muted, textDecorationLine: 'line-through', fontSize: 12 },
})
