import { useAppLanguage } from '../../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { CartPill, nativeCartDock } from '../../components/booking/CartPill'
import { BookingHeader } from '../../components/booking/BookingUI'
import { BusinessCard } from '../../components/BusinessCard'
import { CategoryBrowser } from '../../components/CategoryBrowser'
import { defaultDiscoveryFilter, DiscoveryFilters, filterProviders } from '../../components/DiscoveryFilters'
import { money, useActiveCheckoutVendor } from '../../lib/booking'
import { useDiscoveryCategory } from '../../lib/discovery-category'
import { businessDistanceKm } from '../../lib/distance'
import { HelpyApiError, loadAddresses, loadCategories, loadProviderCatalog, type HomeAddress, type HomeBusiness, type HomeCategory } from '../../lib/helpy-api'
import { readSelectedAddressId } from '../../lib/session'
import { colors, radius, space, touch } from '../../lib/theme'
import { useSavedBusinesses } from '../../lib/use-saved-businesses'

type CatalogResult = {
  categoryId?: number
  revision: number
  businesses: HomeBusiness[]
  error?: 'session' | 'request'
}

export default function ServicesScreen() {
  const { t, direction, language, rtl } = useAppLanguage()
  const { picker, categoryId: categoryParam } = useLocalSearchParams<{ picker?: string; categoryId?: string }>()
  const focused = useIsFocused()
  const cartVendor = useActiveCheckoutVendor()
  const { categoryId, selectCategory } = useDiscoveryCategory()
  const savedBusinesses = useSavedBusinesses()
  const [categories, setCategories] = useState<{ rows: HomeCategory[]; failed?: boolean }>()
  const [categoryRevision, setCategoryRevision] = useState(0)
  const [providerRevision, setProviderRevision] = useState(0)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(defaultDiscoveryFilter)
  const [result, setResult] = useState<CatalogResult>()
  const [address, setAddress] = useState<HomeAddress>()

  const requestedId = categoryParam === undefined ? categoryId : Number(categoryParam)
  const selectedId = Number.isSafeInteger(requestedId) && Number(requestedId) > 0 ? requestedId : undefined
  const category = categories?.rows.find(row => row.id === selectedId)
  const current = result?.categoryId === selectedId && result?.revision === providerRevision ? result : undefined
  const matches = useMemo(() => filterProviders(current?.businesses ?? [], query, filter), [current, filter, query])
  const list = useRef<FlatList<typeof matches[number]>>(null)

  useEffect(() => {
    const controller = new AbortController()
    void loadCategories(controller.signal, language).then(rows => {
      if (!controller.signal.aborted) setCategories({ rows })
    }).catch(() => {
      if (!controller.signal.aborted) setCategories({ rows: [], failed: true })
    })
    return () => controller.abort()
  }, [categoryRevision, language])

  useEffect(() => {
    const controller = new AbortController()
    void loadProviderCatalog(controller.signal, selectedId, language).then(businesses => {
      if (!controller.signal.aborted) setResult({ categoryId: selectedId, revision: providerRevision, businesses })
    }).catch(cause => {
      if (!controller.signal.aborted) setResult({
        categoryId: selectedId, revision: providerRevision, businesses: [],
        error: cause instanceof HelpyApiError && cause.status === 401 ? 'session' : 'request',
      })
    })
    return () => controller.abort()
  }, [language, providerRevision, selectedId])

  useEffect(() => { list.current?.scrollToOffset({ offset: 0, animated: false }) }, [filter, query, selectedId])

  useFocusEffect(useCallback(() => {
    let active = true
    void Promise.all([loadAddresses(), readSelectedAddressId()]).then(([rows, id]) => {
      if (active) setAddress(rows.find(item => item.id === id) ?? rows.find(item => item.isDefault) ?? rows[0])
    }).catch(() => undefined)
    return () => { active = false }
  }, []))

  function select(id?: number) {
    selectCategory(id)
    router.setParams({ categoryId: id ? String(id) : 'all', picker: undefined })
  }

  function retry() {
    if (current?.error === 'session') router.replace('/sign-in')
    else setProviderRevision(value => value + 1)
  }

  const title = category ? t('{category} providers', { category: category.name }) : t('All providers')
  const showPrice = filter.budget !== 'any' || filter.sort !== 'default'

  return <SafeAreaView style={[styles.screen, { direction }]} edges={['left', 'right']}>
    <BookingHeader title={t('Services')} back={false}>
      <View style={styles.search}>
        <Ionicons name="search" size={21} color={colors.searchIcon} accessible={false} />
        <TextInput accessibilityLabel={t('Search service providers')} placeholder={t('Search providers or services')}
          value={query} onChangeText={setQuery} maxLength={255} returnKeyType="search"
          placeholderTextColor={colors.placeholder} style={[styles.input, rtl && { textAlign: 'right' }]} />
        {query ? <Pressable accessibilityRole="button" accessibilityLabel={t('Clear provider search')}
          onPress={() => setQuery('')} style={styles.clear}>
          <Ionicons name="close-circle" size={19} color={colors.searchIcon} accessible={false} />
        </Pressable> : null}
      </View>
    </BookingHeader>
    <View style={styles.header}>
      <CategoryBrowser categories={categories?.rows ?? []} categoryId={selectedId} onSelect={select}
        refreshing={!categories} onRetry={categories?.failed ? () => {
          setCategories(undefined)
          setCategoryRevision(value => value + 1)
        } : undefined}
        openFromLink={picker === 'categories'} onCloseLink={() => router.setParams({ picker: undefined })} />
      <View style={styles.resultsHeading}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
        <DiscoveryFilters value={filter} onApply={setFilter} label={t('Filter & sort')} showLabel />
      </View>
    </View>

    <FlatList ref={list} data={matches} keyExtractor={({ business }) => String(business.id)}
      contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false} ItemSeparatorComponent={ProviderSeparator}
      renderItem={({ item: { business, cheapest } }) => <BusinessCard
        business={business}
        detail={showPrice && cheapest > 0 ? t('From {price}', { price: money(cheapest) }) : undefined}
        distanceKm={businessDistanceKm(address, business)}
        onSave={() => void savedBusinesses.toggle(String(business.id)).catch(() => Alert.alert(t('Couldn’t save provider'), t('Try again.')))}
        saved={savedBusinesses.ids.includes(String(business.id))}
      />}
      ListEmptyComponent={!current ? <LoadingProviders /> : <View style={styles.state}>
        <Ionicons name={current.error ? 'cloud-offline-outline' : 'search-outline'} color={colors.blue} size={30} accessible={false} />
        <Text accessibilityRole={current.error ? 'alert' : undefined} style={styles.stateText}>
          {current.error === 'session' ? t('Your session expired') : current.error ? t('Couldn’t load providers')
            : query.trim() || filter.budget !== 'any' ? t('No providers match your filters') : t('No providers here yet')}
        </Text>
        {current.error ? <Pressable accessibilityRole="button" style={styles.action} onPress={retry}>
          <Text style={styles.actionLabel}>{current.error === 'session' ? t('Sign in') : t('Try again')}</Text>
        </Pressable> : null}
      </View>}
    />
    {!nativeCartDock ? <CartPill active={focused} vendorId={cartVendor} /> : null}
  </SafeAreaView>
}

function ProviderSeparator() {
  return <View style={styles.separator} />
}

function LoadingProviders() {
  const { t } = useAppLanguage()
  return <View accessibilityRole="progressbar" accessibilityLabel={t('Loading providers')}>
    {[0, 1, 2].map(index => <View key={index} style={styles.skeletonRow}>
      <View style={[styles.skeleton, styles.skeletonLogo]} />
      <View style={styles.skeletonCopy}>
        <View style={[styles.skeleton, { width: '70%', height: 16 }]} />
        <View style={[styles.skeleton, { width: '43%', height: 13 }]} />
      </View>
    </View>)}
  </View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  header: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.sm, gap: space.sm },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48,
    paddingStart: space.md, paddingEnd: space.xs, backgroundColor: colors.white, borderRadius: radius.circle },
  input: { flex: 1, color: colors.ink, fontSize: 15, paddingVertical: space.sm },
  clear: { minWidth: touch.min, minHeight: touch.min, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.xxxl },
  resultsHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  sectionTitle: { flexShrink: 1, color: colors.ink, fontSize: 21, fontWeight: '800', letterSpacing: -0.35 },
  separator: { height: space.sm },
  state: { alignItems: 'center', paddingVertical: space.xxxl, gap: space.md },
  stateText: { color: colors.ink, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  action: { minHeight: touch.min, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { color: colors.blue, fontSize: 14, fontWeight: '700' },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', minHeight: 75, gap: space.md, padding: space.md, marginBottom: space.sm,
    borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider },
  skeletonCopy: { flex: 1, gap: space.sm },
  skeleton: { backgroundColor: colors.skeleton, borderRadius: radius.sm },
  skeletonLogo: { width: 48, height: 48, borderRadius: radius.md },
})
