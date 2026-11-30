import { useAppLanguage } from '../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { useIsFocused } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { BookingSheet } from '../components/booking/BookingSheet'
import { CartPill } from '../components/booking/CartPill'
import { goBack, RoundButton } from '../components/booking/BookingUI'
import { catalogImageAspectRatio, ServiceListingCard } from '../components/ServiceListingCard'
import { useActiveCheckoutVendor } from '../lib/booking'
import { loadServiceCatalogPage, type HomeService, type ServiceCatalogSort } from '../lib/helpy-api'
import { openFeaturedService } from '../lib/service-navigation'
import { colors, radius, space, touch } from '../lib/theme'

const sorts: { id: ServiceCatalogSort; label: string }[] = [
  { id: 'recently_added', label: 'Newest' },
  { id: 'price_low_high', label: 'Price low to high' },
  { id: 'price_high_low', label: 'Price high to low' },
]

type CatalogResult = { sort: ServiceCatalogSort; services: HomeService[]; nextPage?: number; error?: boolean }

export default function FeaturedServicesScreen() {
  const { t, direction, rtl, language } = useAppLanguage()
  const focused = useIsFocused()
  const { width, fontScale } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const contentWidth = width - insets.left - insets.right
  const columns = contentWidth < 350 || fontScale > 1.35 ? 1 : contentWidth >= 640 ? 3 : 2
  const cardWidth = Math.floor((contentWidth - 2 * space.lg - (columns - 1) * space.md) / columns)
  const cartVendor = useActiveCheckoutVendor()
  const [sort, setSort] = useState<ServiceCatalogSort>('recently_added')
  const [sortOpen, setSortOpen] = useState(false)
  const [result, setResult] = useState<CatalogResult>()
  const [loadingMore, setLoadingMore] = useState(false)
  const pending = useRef<AbortController>(undefined)
  const current = result?.sort === sort ? result : undefined
  const activeSort = sorts.find(option => option.id === sort)

  const load = useCallback((page: number) => {
    if (pending.current) return
    const controller = new AbortController()
    const { signal } = controller
    pending.current = controller
    if (page > 1) setLoadingMore(true)
    else setResult(undefined)

    void loadServiceCatalogPage(page, sort, signal, language).then(({ services, hasMore }) => {
      if (signal.aborted) return
      setResult(previous => {
        const existing = page > 1 && previous?.sort === sort ? previous.services : []
        const seen = new Set(existing.map(service => service.serviceVendorMapId))
        const additions = services.filter(service => !seen.has(service.serviceVendorMapId))
        return { sort, services: [...existing, ...additions], nextPage: hasMore && additions.length ? page + 1 : undefined }
      })
    }).catch(() => {
      if (!signal.aborted) setResult(previous => ({
        sort, services: page > 1 && previous?.sort === sort ? previous.services : [], nextPage: page, error: true,
      }))
    }).finally(() => {
      if (pending.current === controller) {
        pending.current = undefined
        setLoadingMore(false)
      }
    })
  }, [language, sort])

  useEffect(() => {
    const timer = setTimeout(() => load(1), 0)
    return () => { clearTimeout(timer); pending.current?.abort(); pending.current = undefined }
  }, [load])

  return <SafeAreaView style={[styles.screen, { direction }]} edges={['top', 'left', 'right']}>
    <View style={styles.header}>
      <RoundButton icon={rtl ? 'arrow-forward' : 'arrow-back'} label={t('Go back')} onPress={goBack} />
      <Pressable accessibilityRole="button" accessibilityLabel={t('Sort services')}
        accessibilityValue={{ text: activeSort ? t(activeSort.label) : undefined }} onPress={() => setSortOpen(true)}
        style={({ pressed }) => [styles.sort, sort !== 'recently_added' && styles.sortActive, pressed && styles.pressed]}>
        <Ionicons name="swap-vertical-outline" size={17} color={colors.ink} accessible={false} />
        <Text style={styles.sortLabel}>{t('Sort')}</Text>
      </Pressable>
    </View>
    <Text accessibilityRole="header" style={styles.title}>{t('Featured services')}</Text>

    {!current ? <LoadingGrid columns={columns} cardWidth={cardWidth} />
      : <FlatList key={columns} data={current.services} keyExtractor={service => String(service.serviceVendorMapId)}
        numColumns={columns} columnWrapperStyle={columns > 1 ? styles.gridRow : undefined}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + (cartVendor ? 80 : space.xl) }]}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => <ServiceListingCard service={item} width={cardWidth} catalog
          onPress={() => openFeaturedService(item)} />}
        onEndReachedThreshold={0.3}
        onEndReached={() => { if (current.nextPage && !current.error) load(current.nextPage) }}
        ListEmptyComponent={<View style={styles.state}>
          <Text style={styles.stateText}>{current.error ? t('Couldn’t load services') : t('No services are currently available.')}</Text>
          {current.error ? <Pressable accessibilityRole="button" style={styles.retry} onPress={() => load(1)}>
            <Text style={styles.sortLabel}>{t('Try again')}</Text>
          </Pressable> : null}
        </View>}
        ListFooterComponent={loadingMore ? <ActivityIndicator accessibilityLabel={t('Loading more services')} color={colors.blue} />
          : current.error && current.services.length ? <Pressable accessibilityRole="button" style={styles.retry}
            onPress={() => { if (current.nextPage) load(current.nextPage) }}>
            <Text style={styles.sortLabel}>{t('Try loading more again')}</Text>
          </Pressable> : null}
      />}

    <CartPill vendorId={cartVendor} active={focused} insetBottom />
    <BookingSheet title={sortOpen ? t('Sort services') : undefined} onClose={() => setSortOpen(false)}>
      {sorts.map(option => <Pressable key={option.id} accessibilityRole="radio" accessibilityLabel={t(option.label)}
        accessibilityState={{ checked: sort === option.id }}
        onPress={() => { setSort(option.id); setSortOpen(false) }} style={[styles.choice, sort === option.id && styles.sortActive]}>
        <Text style={styles.choiceLabel}>{t(option.label)}</Text>
        <Ionicons name={sort === option.id ? 'checkmark-circle' : 'ellipse-outline'} size={22}
          color={sort === option.id ? colors.blue : colors.muted} accessible={false} />
      </Pressable>)}
    </BookingSheet>
  </SafeAreaView>
}

function LoadingGrid({ columns, cardWidth }: { columns: number; cardWidth: number }) {
  const { t } = useAppLanguage()
  return <View style={styles.list} accessible accessibilityRole="progressbar" accessibilityLabel={t('Loading services')}>
    {[0, 1].map(row => <View key={row} style={styles.gridRow}>
      {Array.from({ length: columns }, (_, index) => <View key={index} style={[styles.skeletonCard, { width: cardWidth }]}>
        <View style={styles.skeletonImage} />
        <View style={styles.skeletonCopy}>
          <View style={styles.skeletonTitle} />
          <View style={styles.skeletonLine} />
        </View>
      </View>)}
    </View>)}
  </View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, paddingHorizontal: space.lg,
    paddingTop: space.sm, paddingBottom: space.md },
  title: { color: colors.ink, fontSize: 31, fontWeight: '800', letterSpacing: -0.65,
    marginHorizontal: space.lg, marginBottom: space.lg },
  sort: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md,
    minHeight: touch.min, borderRadius: radius.pill, backgroundColor: '#f4f1ec' },
  sortActive: { backgroundColor: '#eae5dc' },
  sortLabel: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  list: { paddingHorizontal: space.lg, gap: space.md },
  gridRow: { flexDirection: 'row', gap: space.md },
  skeletonCard: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider, borderRadius: radius.lg, overflow: 'hidden' },
  skeletonImage: { aspectRatio: catalogImageAspectRatio, backgroundColor: colors.skeleton },
  skeletonCopy: { minHeight: 76, padding: space.md, gap: space.sm },
  skeletonTitle: { backgroundColor: colors.skeleton, width: '76%', height: 15, borderRadius: radius.xs },
  skeletonLine: { backgroundColor: colors.skeleton, width: '54%', height: 11, borderRadius: radius.xs },
  state: { alignItems: 'center', paddingVertical: space.xxxl, gap: space.sm },
  stateText: { color: colors.ink, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  retry: { minHeight: touch.min, alignItems: 'center', justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch.min,
    borderRadius: radius.md, padding: space.md, backgroundColor: colors.imageFallback },
  choiceLabel: { flex: 1, color: colors.ink, fontWeight: '700', fontSize: 15 },
  pressed: { opacity: 0.72 },
})
