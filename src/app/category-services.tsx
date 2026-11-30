import { useAppLanguage } from '../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { useIsFocused, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { BusinessCard } from '../components/BusinessCard'
import { CategoryArtwork } from '../components/CategoryArtwork'
import { defaultDiscoveryFilter, DiscoveryFilters, filterProviders } from '../components/DiscoveryFilters'
import { goBack } from '../components/booking/BookingUI'
import { loadCategoryBusinesses, type HomeBusiness } from '../lib/helpy-api'
import { colors, radius, space, touch } from '../lib/theme'

function ProviderRowsLoading() {
  const { t } = useAppLanguage()
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={t('Loading providers')} style={styles.list}>
    {[0, 1, 2].map(row => <View style={styles.row} key={row}>
      <View style={[styles.skeleton, styles.skeletonLogo]} />
      <View style={styles.rowCopy}>
        <View style={[styles.skeleton, styles.skeletonName]} />
        <View style={[styles.skeleton, styles.skeletonSummary]} />
      </View>
    </View>)}
  </View>
}

export default function CategoryServicesScreen() {
  const { t, direction, rtl, language } = useAppLanguage()
  const params = useLocalSearchParams<{ categoryId?: string; label?: string }>()
  const categoryId = Number(params.categoryId)
  const label = params.label?.trim() || t('Category')
  const isFocused = useIsFocused()
  const insets = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(defaultDiscoveryFilter)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; businesses: HomeBusiness[]; error?: string }>()
  const requestKey = `${categoryId}:${language}:${attempt}`
  const loaded = result?.key === requestKey ? result : undefined

  useEffect(() => {
    const controller = new AbortController()
    void loadCategoryBusinesses(categoryId, controller.signal, language).then(businesses => {
      if (!controller.signal.aborted) setResult({ key: requestKey, businesses })
    }).catch(reason => {
      if (!controller.signal.aborted) setResult({
        key: requestKey,
        businesses: [],
        error: reason instanceof Error ? reason.message : 'Please try again.',
      })
    })
    return () => controller.abort()
  }, [categoryId, language, requestKey])

  const search = query.trim().toLowerCase()
  const businesses = filterProviders(loaded?.businesses ?? [], query, filter)
  const filtered = !!search || filter.budget !== 'any'

  return <SafeAreaView style={[styles.screen, { direction }]} edges={['top', 'left', 'right']}>
    {isFocused ? <StatusBar style="light" /> : null}
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Go back')} onPress={goBack} style={styles.back}>
        <Ionicons name={rtl ? 'arrow-forward' : 'arrow-back'} size={23} color={colors.white} />
      </Pressable>
      <View style={styles.headerRow}>
        <Text accessibilityRole="header" style={styles.title}>{label}</Text>
        <CategoryArtwork name={label} style={styles.artwork} />
      </View>
    </View>
    <View style={styles.panel}>
      <View style={styles.toolbar}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={21} color={colors.muted} />
          <TextInput accessibilityLabel={t('Search {name}', { name: label })} placeholder={t('Search {name}', { name: label })}
            placeholderTextColor={colors.muted} style={[styles.search, rtl && { textAlign: 'right' }]} value={query} onChangeText={setQuery}
            returnKeyType="search" autoCorrect={false} />
          {query ? <Pressable accessibilityRole="button" accessibilityLabel={t('Clear search')} onPress={() => setQuery('')}
            style={styles.clear}>
            <Ionicons name="close-circle" size={20} color={colors.muted} />
          </Pressable> : null}
        </View>
        {loaded && !loaded.error && loaded.businesses.length ? <DiscoveryFilters value={filter} onApply={setFilter} label={t('Filter providers')} /> : null}
      </View>
      <Text accessibilityRole="header" style={styles.heading}>{t('Providers')}</Text>
      {!loaded ? <ProviderRowsLoading /> : loaded.error ? <View accessibilityRole="alert" style={styles.state}>
        <Ionicons name="cloud-offline-outline" size={28} color={colors.blue} />
        <Text style={styles.stateTitle}>{t('Couldn’t load providers')}</Text>
        <Text style={styles.stateText}>{loaded.error}</Text>
        <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={styles.retry}>
          <Text style={styles.retryLabel}>{t('Try again')}</Text>
        </Pressable>
      </View> : <FlatList
        data={businesses}
        keyExtractor={item => String(item.business.id)}
        contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, space.lg) }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={({ item }) => <BusinessCard business={item.business}
          detail={[...new Set(item.offers.map(service => service.name))].slice(0, 2).join(' · ')} />}
        ListEmptyComponent={<View style={styles.state}>
          <Text style={styles.stateTitle}>{filtered ? t('No providers match') : t('No providers in this category yet')}</Text>
          {filtered ? <Pressable accessibilityRole="button" onPress={() => { setQuery(''); setFilter(defaultDiscoveryFilter) }} style={styles.retry}>
            <Text style={styles.retryLabel}>{t('Clear search and filters')}</Text>
          </Pressable> : null}
        </View>}
      />}
    </View>
  </SafeAreaView>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.blue },
  header: { paddingHorizontal: space.lg, paddingBottom: space.md },
  back: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center', borderRadius: radius.circle, backgroundColor: 'rgba(255,255,255,0.16)' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xs },
  title: { color: colors.white, flex: 1, fontSize: 35, fontWeight: '800', letterSpacing: -0.9 },
  artwork: { width: 88, height: 88, borderRadius: radius.xl },
  panel: { flex: 1, backgroundColor: colors.white, borderTopStartRadius: radius.sheet, borderTopEndRadius: radius.sheet, paddingTop: space.lg },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg },
  searchBox: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingStart: space.md, paddingEnd: space.sm, backgroundColor: colors.imageFallback, borderRadius: radius.md },
  search: { flex: 1, minHeight: 48, color: colors.ink, fontSize: 16 },
  clear: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  heading: { marginHorizontal: space.lg, marginTop: space.xl, marginBottom: space.sm, color: colors.ink, fontSize: 23, fontWeight: '800', letterSpacing: -0.4 },
  list: { paddingHorizontal: space.lg, gap: space.sm },
  row: { minHeight: 75, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md,
    borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider },
  rowCopy: { flex: 1, minWidth: 0, gap: space.xs },
  state: { alignItems: 'center', paddingTop: space.xxxl, paddingHorizontal: space.lg, gap: space.sm },
  stateTitle: { color: colors.ink, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  stateText: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  retry: { minHeight: touch.min, justifyContent: 'center', paddingHorizontal: space.lg },
  retryLabel: { color: colors.blue, fontWeight: '700' },
  skeleton: { backgroundColor: colors.skeleton, borderRadius: radius.sm },
  skeletonLogo: { width: 48, height: 48, borderRadius: radius.md },
  skeletonName: { height: 16, width: '55%' },
  skeletonSummary: { height: 12, width: '75%' },
})
