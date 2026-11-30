import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'
import { BusinessCard } from '../components/BusinessCard'
import { ServiceTypeTag, serviceTypeLabel } from '../components/ServiceTypeTag'
import { AccountLoading, AccountNotice, AccountPage } from '../components/account/AccountUI'
import { BookingImage } from '../components/booking/BookingUI'
import { useAppLanguage, type AppLanguage } from '../lib/app-language'
import { money } from '../lib/booking'
import { loadProviderCatalog, type HomeBusiness, type HomeService } from '../lib/helpy-api'
import { colors, radius, space, touch } from '../lib/theme'
import { useFavoriteServices } from '../lib/use-favorite-services'
import { useSavedBusinesses } from '../lib/use-saved-businesses'

type ProviderList = { language: AppLanguage; revision: number; rows?: HomeBusiness[] }

export default function FavoritesScreen() {
  const { t, language } = useAppLanguage()
  const [tab, setTab] = useState<'Services' | 'Providers'>('Services')
  const [providerList, setProviderList] = useState<ProviderList>()
  const [revision, setRevision] = useState(0)
  const favorites = useFavoriteServices()
  const saved = useSavedBusinesses()
  const items = favorites.data?.services ?? []
  const providersSelected = tab === 'Providers'
  const loadProviders = providersSelected && saved.ids.length > 0
  const catalog = providerList?.language === language ? providerList : undefined
  const providers = new Map(catalog?.rows?.map(row => [String(row.id), row]))

  useEffect(() => {
    if (!loadProviders) return
    const controller = new AbortController()
    void loadProviderCatalog(controller.signal, undefined, language).then(rows => {
      if (!controller.signal.aborted) setProviderList({ language, revision, rows })
    }).catch(() => {
      if (!controller.signal.aborted) setProviderList({ language, revision })
    })
    return () => controller.abort()
  }, [language, loadProviders, revision])

  function open(service: HomeService) {
    router.push({ pathname: '/service-detail', params: {
      serviceVendorMapId: String(service.serviceVendorMapId), name: service.name, photo: service.image,
    } })
  }

  async function remove(service: HomeService) {
    try {
      await favorites.change(service, false)
    } catch {
      Alert.alert(t('Couldn’t update favorites'), t('Try again'))
      void favorites.load(true)
    }
  }

  async function removeProvider(id: string) {
    try { await saved.toggle(id) }
    catch { Alert.alert(t('Couldn’t update favorites'), t('Try again')) }
  }

  function refreshProviders() { setRevision(current => current + 1) }

  return <AccountPage title={t('Favorites')}
    refreshing={providersSelected ? Boolean(catalog && catalog.revision < revision) : favorites.refreshing}
    onRefresh={providersSelected ? (loadProviders ? refreshProviders : undefined)
      : favorites.savingId ? undefined : () => void favorites.load(true)}>
    <View accessibilityRole="tablist" style={styles.tabs}>
      {(['Services', 'Providers'] as const).map(option => <Pressable key={option} accessibilityRole="tab"
        accessibilityState={{ selected: tab === option }} onPress={() => setTab(option)}
        style={[styles.tab, tab === option && styles.activeTab]}>
        <Text style={[styles.tabText, tab === option && styles.activeTabText]}>{t(option)}</Text>
      </Pressable>)}
    </View>
    {providersSelected ? <>
      {saved.loading || (loadProviders && !catalog) ? <AccountLoading /> : !saved.ids.length ? <AccountNotice icon="heart-outline"
        title={t('No saved providers yet')} detail={t('Save a provider to find them here again.')}
        action={t('Browse providers')} onPress={() => router.navigate('/(tabs)/services')} />
        : !catalog?.rows ? <AccountNotice icon="cloud-offline-outline" title={t('Couldn’t load saved providers')}
          action={t('Try again')} onPress={refreshProviders} />
          : [...saved.ids].reverse().map(id => {
            const provider = providers.get(id)
            return provider ? <BusinessCard key={id} business={provider} saved onSave={() => void removeProvider(id)} />
              : <View key={id} style={[styles.card, styles.unavailable]}>
                <Text style={[styles.title, styles.copy]}>{t('Provider unavailable')}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={t('Remove from favorites')}
                  style={styles.heart} onPress={() => void removeProvider(id)}>
                  <Ionicons name="heart" size={21} color={colors.heart} accessible={false} />
                </Pressable>
              </View>
          })}
    </> : favorites.loading ? <AccountLoading /> : favorites.error ? <AccountNotice icon="cloud-offline-outline"
      title={t('Couldn’t load favorites')} action={t('Try again')} onPress={() => void favorites.load()} />
      : !favorites.data?.accessToken ? <AccountNotice icon="heart-outline" title={t('Sign in to see your favorites')}
        action={t('Sign in')} onPress={() => router.push('/sign-in')} />
      : items.length ? items.map(service => <View key={service.serviceVendorMapId} style={styles.card}>
        <Pressable accessibilityRole="button"
          accessibilityLabel={[service.name, t(serviceTypeLabel(service.bookingTypeId) ?? '')].filter(Boolean).join(', ')}
          onPress={() => open(service)}
          style={({ pressed }) => [styles.service, pressed && styles.pressed]}>
          <BookingImage uri={service.image} style={styles.image} placeholder />
          <View style={styles.copy}>
            <Text style={styles.title} numberOfLines={2}>{service.name}</Text>
            <Text style={styles.provider} numberOfLines={1}>{service.provider}</Text>
            <Text style={styles.price}>{service.price > 0 ? money(service.price) : t('Price on request')}</Text>
            <ServiceTypeTag bookingTypeId={service.bookingTypeId} />
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t('Remove from favorites')}, ${service.name}`}
          accessibilityState={{ disabled: Boolean(favorites.savingId), busy: favorites.savingId === service.serviceVendorMapId }}
          disabled={Boolean(favorites.savingId)} onPress={() => void remove(service)}
          style={({ pressed }) => [styles.heart, (pressed || favorites.savingId === service.serviceVendorMapId) && styles.pressed]}>
          <Ionicons name="heart" size={21} color={colors.heart} accessible={false} />
        </Pressable>
      </View>) : <AccountNotice icon="heart-outline" title={t('No favorites yet')} detail={t('Save a service to find it here again.')}
        action={t('Browse services')} onPress={() => router.navigate('/(tabs)/services')} />}
  </AccountPage>
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', padding: 4, gap: 4, borderRadius: radius.circle, backgroundColor: colors.imageFallback },
  tab: { flex: 1, minHeight: touch.min, borderRadius: radius.circle, alignItems: 'center', justifyContent: 'center' },
  activeTab: { backgroundColor: colors.white },
  tabText: { color: colors.muted, fontSize: 14, fontWeight: '700' },
  activeTabText: { color: colors.blue },
  unavailable: { paddingStart: space.md, minHeight: 66 },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.xs, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.sheetDivider, borderRadius: radius.lg, paddingEnd: space.sm, backgroundColor: colors.white },
  service: { flex: 1, minWidth: 0, alignItems: 'center', flexDirection: 'row', gap: space.md, padding: space.md },
  image: { width: 68, height: 68, borderRadius: radius.md },
  copy: { flex: 1, minWidth: 0, gap: space.xs },
  title: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  provider: { color: colors.muted, fontSize: 13 },
  price: { color: colors.blue, fontSize: 13, fontWeight: '700' },
  heart: { width: touch.min, height: touch.min, borderRadius: radius.circle, alignItems: 'center',
    justifyContent: 'center', backgroundColor: '#fce9ee' },
  pressed: { opacity: 0.6 },
})
