import { useAppLanguage } from '../../lib/app-language'
import { CartPill, nativeCartDock } from '../../components/booking/CartPill'
import { HomeBookingCard } from '../../components/booking/HomeBookingCard'
import { useActiveCheckoutVendor, useBookingSession } from '../../lib/booking'
import { bookingRepeatTarget, latestRepeatBooking, nextActiveBooking } from '../../lib/booking-status'
import { useBookingRecords, useRefreshBookingsOnFocus } from '../../lib/use-booking-records'
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons'
import { router, useFocusEffect, useIsFocused } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Animated, Image, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { BusinessCard } from '../../components/BusinessCard'
import { CategoryBrowser } from '../../components/CategoryBrowser'
import { BottomSheet } from '../../components/BottomSheet'
import { LaunchPoster } from '../../components/LaunchPoster'
import { ServiceListingCard } from '../../components/ServiceListingCard'
import { beginAddAddressDraft, beginEditAddressDraft, consumePendingAddressSelection } from '../../lib/address-draft'
import { useDiscoveryCategory } from '../../lib/discovery-category'
import { addressCoordinates, HelpyApiError, loadAddresses, loadHomeData, setRequestLocation, type HomeAddress, type HomeBanner, type HomeBusiness, type HomeCategory, type HomeDeal, type HomeService } from '../../lib/helpy-api'
import { openFeaturedService } from '../../lib/service-navigation'
import { readSelectedAddressId, writeSelectedAddressId } from '../../lib/session'
import { colors, radius, space, touch } from '../../lib/theme'
import { useSavedBusinesses } from '../../lib/use-saved-businesses'

const BLUE = colors.blue
const INK = colors.ink
const MUTED = colors.muted

type HomeLoadError = { message: string; signIn: boolean }

function BannerCard({ banner, width, height, onPress }: { banner: HomeBanner; width: number; height: number; onPress?: () => void }) {
  const [failed, setFailed] = useState(false)
  return <Pressable accessibilityLabel={banner.name} accessibilityRole="button" onPress={onPress} style={[styles.banner, { height, width }]}>
    {banner.image && !failed ? <Image source={{ uri: banner.image }} style={styles.bannerImage} resizeMode="cover" onError={() => setFailed(true)} /> : <View style={styles.bannerFallback}><Text numberOfLines={2} style={styles.bannerFallbackTitle}>{banner.name}</Text></View>}
  </Pressable>
}

function HomeSkeleton({ bannerHeight, categoryColumns, featuredCardWidth }: { bannerHeight: number; categoryColumns: number; featuredCardWidth: number }) {
  const { t } = useAppLanguage()
  return <View accessibilityLabel={t('Loading Home')} accessibilityRole="progressbar" style={styles.skeletonPage}>
    <View style={[styles.skeletonBlock, styles.skeletonBanner, { height: bannerHeight }]} />
    <View style={styles.skeletonDots}>{[0, 1, 2, 3].map(index => <View key={index} style={[styles.skeletonBlock, styles.skeletonDot]} />)}</View>
    <View style={[styles.skeletonBlock, styles.skeletonTitle]} />
    <View style={styles.discoveryRail}>{Array.from({ length: categoryColumns }, (_, index) => <View key={index} style={styles.skeletonCategory}><View style={[styles.skeletonBlock, styles.skeletonCategoryArt]} /><View style={[styles.skeletonBlock, styles.skeletonCaption]} /></View>)}</View>
    <View style={[styles.skeletonBlock, styles.skeletonTitle]} />
    <View style={styles.discoveryRail}>{[0, 1].map(index => <View key={index} style={[styles.skeletonFeaturedCard, { width: featuredCardWidth }]}>
      <View style={[styles.skeletonBlock, styles.skeletonFeaturedImage]} />
      <View style={styles.skeletonFeaturedCopy}>
        <View style={[styles.skeletonBlock, styles.skeletonFeaturedName]} />
        <View style={[styles.skeletonBlock, styles.skeletonCaption]} />
      </View>
    </View>)}</View>
    <View style={[styles.skeletonBlock, styles.skeletonTitle]} />
    <View style={styles.providerList}>{[0, 1].map(index => <View key={index} style={styles.skeletonBusiness}>
      <View style={[styles.skeletonBlock, styles.skeletonBusinessImage]} />
      <View style={[styles.skeletonBlock, styles.skeletonCaption]} />
    </View>)}</View>
  </View>
}

/** Opens the map-first Add Address flow. */
function onAddAddress(existing: HomeAddress[], selected: HomeAddress | undefined) {
  // The selected address (if it has coordinates) is the map's fallback centre when location is denied.
  beginAddAddressDraft(existing.map(item => item.title), addressCoordinates(selected))
  router.push('/add-address')
}

/** Opens the same map-first flow in edit mode. */
function onEditAddress(address: HomeAddress) {
  beginEditAddressDraft(address)
  router.push({ pathname: '/add-address', params: { mode: 'edit' } })
}

export default function HomeScreen() {
  const { t, direction, language, rtl } = useAppLanguage()
  const { categoryId, selectCategory } = useDiscoveryCategory()
  const { bookings } = useBookingRecords()
  const activeBooking = nextActiveBooking(bookings)
  const lastBooking = latestRepeatBooking(bookings)
  const repeatTarget = bookingRepeatTarget(lastBooking, true)
  useRefreshBookingsOnFocus()
  const activeCheckout = useActiveCheckoutVendor()
  const session = useBookingSession()
  const isFocused = useIsFocused()
  const insets = useSafeAreaInsets()
  const { width: viewportWidth } = useWindowDimensions()
  const bannerWidth = Math.max(1, Math.min(viewportWidth - space.lg * 2, 1068))
  const bannerHeight = Math.round(Math.min(240, bannerWidth * 0.42))
  const featuredCardWidth = Math.max(128, Math.min(208, Math.floor((bannerWidth - 2 * space.md - space.sm) / 2)))
  const categoryColumns = Math.min(8, Math.max(1, Math.floor((viewportWidth - space.lg * 2) / 88)))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<HomeLoadError>()
  const [banners, setBanners] = useState<HomeBanner[]>([])
  const [categories, setCategories] = useState<HomeCategory[]>([])
  const [services, setServices] = useState<HomeService[]>([])
  const [featuredServices, setFeaturedServices] = useState<HomeService[]>([])
  const [businesses, setBusinesses] = useState<HomeBusiness[]>([])
  const [homeProviders, setHomeProviders] = useState<HomeBusiness[]>([])
  const [hasPopularProviders, setHasPopularProviders] = useState(false)
  const [deals, setDeals] = useState<HomeDeal[]>([])
  const [addresses, setAddresses] = useState<HomeAddress[]>([])
  const [selectedAddress, setSelectedAddress] = useState<HomeAddress | undefined>()
  const [locationSheet, setLocationSheet] = useState<'closed' | 'open' | 'closing'>('closed')
  const [notificationUnread, setNotificationUnread] = useState(false)
  const [query, setQuery] = useState('')
  const [activeBanner, setActiveBanner] = useState(0)
  const [bannerAutoplayReset, setBannerAutoplayReset] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const savedBusinesses = useSavedBusinesses()
  const bannerRef = useRef<ScrollView | null>(null)
  const bannerScrollX = useMemo(() => new Animated.Value(0), [])
  const afterLocationDismiss = useRef<(() => void) | undefined>(undefined)
  const autoPlayRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const load = useCallback(async (showSkeleton = false) => {
    if (showSkeleton) { setLoading(true); setError(undefined) }
    try {
      const data = await loadHomeData({ force: !showSkeleton, language })
      setBanners(data.banners)
      setCategories(data.categories)
      setServices(data.services)
      setFeaturedServices(data.featuredServices)
      setBusinesses(data.businesses)
      setHomeProviders(data.homeProviders)
      setHasPopularProviders(data.hasPopularProviders)
      setDeals(data.deals)
      setAddresses(data.addresses)
      setNotificationUnread(data.hasUnreadNotifications)
      bannerRef.current?.scrollTo({ x: 0, animated: false })
      bannerScrollX.setValue(0)
      setActiveBanner(0)
      const storedId = await readSelectedAddressId()
      const selected = data.addresses.find(item => item.id === storedId) || data.addresses.find(item => item.isDefault) || data.addresses[0]
      setSelectedAddress(selected)
      setRequestLocation(addressCoordinates(selected))
      setError(undefined)
    } catch (reason) {
      const status = reason instanceof HelpyApiError ? reason.status : undefined
      const signIn = status === 401
      const message = signIn ? 'Sign in again to continue.'
        : status === 0 ? 'Check your connection and try again.' : 'Try again in a moment.'
      if (showSkeleton) setError({ message, signIn })
      else if (signIn) Alert.alert(t('Your session expired'), message, [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Sign in'), onPress: () => router.replace('/sign-in') },
      ])
      else Alert.alert(t('Couldn’t refresh Home'), message)
    } finally {
      if (showSkeleton) setLoading(false)
    }
  }, [bannerScrollX, language, t])

  useEffect(() => {
    const timer = setTimeout(() => { void load(true) }, 0)
    return () => clearTimeout(timer)
  }, [load])

  const category = categories.find(item => item.id === categoryId)
  const filteredServices = useMemo(() => {
    const value = query.trim().toLowerCase()
    if (!value) return services
    return services.filter(service => (!category || service.categoryId === category.id)
      && `${service.name} ${service.provider} ${service.category}`.toLowerCase().includes(value))
  }, [category, query, services])

  const providers = category ? businesses.filter(business => business.services.some(service => service.categoryId === category.id))
    : homeProviders
  const featured = category ? featuredServices.filter(service => service.categoryId === category.id) : featuredServices
  const visibleDeals = category ? deals.filter(deal => deal.service.categoryId === category.id) : deals

  function browseProviders(id?: number, showPicker = false) {
    selectCategory(id)
    router.navigate({ pathname: '/(tabs)/services', params: {
      categoryId: id ? String(id) : 'all', picker: showPicker ? 'categories' : undefined,
    } })
  }

  const closeLocation = () => setLocationSheet('closing')
  const runLocationAction = useCallback(() => {
    const action = afterLocationDismiss.current
    afterLocationDismiss.current = undefined
    action?.()
    setLocationSheet('closed')
  }, [])

  function closeLocationThen(action: () => void) {
    afterLocationDismiss.current = action
    closeLocation()
  }

  const selectAddress = async (address: HomeAddress) => {
    setSelectedAddress(address)
    setRequestLocation(addressCoordinates(address))
    closeLocation()
    await writeSelectedAddressId(address.id)
  }

  useFocusEffect(useCallback(() => {
    const pending = consumePendingAddressSelection()
    if (!pending) return
    let active = true
    void loadAddresses()
      .then(async rows => {
        if (!active) return
        setAddresses(rows)
        const selected = rows.find(item => item.id === pending.addressId) || rows.find(item => item.isDefault) || rows[0]
        if (!selected) return
        setSelectedAddress(selected)
        setRequestLocation(addressCoordinates(selected))
        await writeSelectedAddressId(selected.id)
      })
      .catch(() => undefined)
    return () => { active = false }
  }, []))

  const openService = (service: HomeService, deal?: HomeDeal) => {
    if (!service.serviceVendorMapId) {
      Alert.alert(t('Service Unavailable'), t('This service is currently unavailable.'))
      return
    }
    router.push({ pathname: '/service-detail', params: { serviceVendorMapId: String(service.serviceVendorMapId), name: service.name, returnTo: 'home',
      ...(deal ? { promoCodeId: String(deal.promoCodeId), variesByBranch: deal.variesByBranch ? '1' : '0',
        ...(deal.branchId ? { previewBranchId: String(deal.branchId) } : {}) } : {}),
    } })
  }

  const openBanner = (banner: HomeBanner) => {
    const type = banner.targetType || (banner.serviceId ? 'service' : '')
    if (type === 'giveaway') {
      router.push('/giveaway')
      return
    }
    if (type === 'url' && banner.redirectUrl && /^https?:\/\//i.test(banner.redirectUrl)) {
      void Linking.openURL(banner.redirectUrl)
      return
    }
    if (type === 'vendor' && banner.targetId) {
      router.push({ pathname: '/business-detail', params: { vendorId: String(banner.targetId) } })
      return
    }
    const service = services.find(item => item.serviceVendorMapId === banner.targetId || item.serviceId === banner.serviceId || item.serviceVendorMapId === banner.serviceId)
    if (service) openService(service)
  }

  const toggleSavedBusiness = async (business: HomeBusiness) => {
    try { await savedBusinesses.toggle(String(business.id)) }
    catch { Alert.alert(t('Could Not Save'), t('Please try again.')) }
  }

  const refreshHome = useCallback(async () => {
    setRefreshing(true)
    try { await load(false) } finally { setRefreshing(false) }
  }, [load])

  const advanceBanner = useCallback((index: number) => {
    if (!banners.length) return
    const next = (index + 1) % banners.length
    bannerRef.current?.scrollTo({ x: next * (bannerWidth + 12), animated: true })
  }, [bannerWidth, banners.length])

  useEffect(() => {
    if (autoPlayRef.current) clearTimeout(autoPlayRef.current)
    if (banners.length < 2) return
    autoPlayRef.current = setTimeout(() => advanceBanner(activeBanner), 5200)
    return () => { if (autoPlayRef.current) clearTimeout(autoPlayRef.current) }
  }, [activeBanner, advanceBanner, bannerAutoplayReset, banners.length])

  const onBannerScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const page = Math.round(event.nativeEvent.contentOffset.x / Math.max(1, bannerWidth + 12))
    const next = Math.max(0, Math.min(page, Math.max(0, banners.length - 1)))
    setActiveBanner(current => current === next ? current : next)
  }

  const onBannerSettled = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    onBannerScroll(event)
    setBannerAutoplayReset(value => value + 1)
  }

  const renderAddressRow = (address: HomeAddress, options: { icon: 'home-outline' | 'business-outline'; selectable: boolean }) => (
    <View key={address.id} style={styles.locationRow}>
      {options.selectable ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('Select {name}', { name: address.title })} onPress={() => void selectAddress(address)} style={({ pressed }) => [styles.locationRowMain, pressed && styles.pressed]}>
          <View style={styles.addressIcon}><Ionicons name={options.icon} size={23} color={INK} /></View>
          <View style={styles.addressCopy}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.addressTitle}>{address.title}</Text>
            <Text numberOfLines={2} ellipsizeMode="tail" style={styles.addressText}>{address.address || t('Address details are unavailable.')}</Text>
          </View>
        </Pressable>
      ) : (
        <View accessibilityLabel={t('Selected location {name}', { name: address.title })} style={styles.locationRowMain}>
          <View style={styles.addressIcon}><Ionicons name={options.icon} size={24} color={INK} /></View>
          <View style={styles.addressCopy}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.addressTitle}>{address.title}</Text>
            <Text numberOfLines={2} ellipsizeMode="tail" style={styles.addressText}>{address.address || t('Address details are unavailable.')}</Text>
          </View>
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Edit {name}', { name: address.title })}
        hitSlop={6}
        onPress={() => closeLocationThen(() => onEditAddress(address))}
        style={({ pressed }) => [styles.editButton, pressed && styles.pressed]}
      >
        <Ionicons name="create-outline" size={22} color={MUTED} />
      </Pressable>
    </View>
  )

  const renderLocationSheet = () => <BottomSheet visible={locationSheet === 'open'} onClose={closeLocation} onDismiss={runLocationAction}
    backdropLabel={t('Close Location Picker')} style={[styles.locationSheet, { direction, paddingBottom: Math.max(insets.bottom, space.xl) }]}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.sheetHandle} />
    <ScrollView contentContainerStyle={styles.sheetScroll} showsVerticalScrollIndicator={false}>
      <View style={styles.sheetHeader}><Text style={styles.sheetTitle}>{t('Currently Selected')}</Text></View>
      {selectedAddress ? renderAddressRow(selectedAddress, { icon: 'home-outline', selectable: false }) : <Text style={styles.emptyLocation}>{t('No saved location is available yet.')}</Text>}
      <Text style={styles.locationsTitle}>{t('My Locations')}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Add New Address')} onPress={() => closeLocationThen(() => onAddAddress(addresses, selectedAddress))} style={({ pressed }) => [styles.addAddress, pressed && styles.pressed]}>
        <MaterialCommunityIcons name="plus-thick" size={22} color={BLUE} />
        <Text style={styles.addAddressText}>{t('Add New Address')}</Text>
      </Pressable>
      {addresses.filter(address => address.id !== selectedAddress?.id).map(address => renderAddressRow(address, { icon: 'business-outline', selectable: true }))}
    </ScrollView>
  </BottomSheet>

  const providerCards = <>
    <View style={styles.sectionHeader}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {category ? t('{category} providers', { category: category.name }) : hasPopularProviders ? t('Popular providers') : t('Discover providers')}
      </Text>
    </View>
    {providers.length ? <View style={styles.providerList}>
      {providers.map(business => <BusinessCard key={business.id} business={business}
        zoomOnOpen onSave={() => void toggleSavedBusiness(business)} saved={savedBusinesses.ids.includes(String(business.id))} />)}
    </View> : <View style={styles.emptyCard}>
      <Text style={styles.emptyText}>{category ? t('No providers in this category yet.') : t('No providers are currently available.')}</Text>
    </View>}
  </>

  return <SafeAreaView edges={!nativeCartDock && activeCheckout ? ['top', 'bottom'] : ['top']} style={[styles.safe, { direction }]}>
    {isFocused ? <StatusBar style="dark" /> : null}
    <Animated.ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl colors={[BLUE]} onRefresh={() => void refreshHome()} refreshing={refreshing} tintColor={BLUE} />} showsVerticalScrollIndicator={false} stickyHeaderIndices={[1]}>
      <View style={styles.topHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Choose a Location')} accessibilityHint={t('Opens your saved addresses')} onPress={() => setLocationSheet('open')} style={({ pressed }) => [styles.locationButton, pressed && styles.pressed]}>
          <View style={styles.locationTagRow}><Text numberOfLines={1} ellipsizeMode="tail" style={styles.locationTag}>{selectedAddress?.title || t('Choose a Location')}</Text></View>
          <View style={styles.locationAddressRow}><Text numberOfLines={1} ellipsizeMode="tail" style={styles.locationAddress}>{selectedAddress?.address || t('Add your preferred address')}</Text><Ionicons name="chevron-down" size={20} color={INK} /></View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Notifications')} accessibilityHint={notificationUnread ? t('You have unread notifications') : undefined} onPress={() => router.push('/notifications')} style={({ pressed }) => [styles.notificationButton, pressed && styles.pressed]}><Ionicons name="notifications-outline" size={24} color={INK} />{notificationUnread ? <View accessibilityElementsHidden style={styles.unreadDot} /> : null}</Pressable>
      </View>
      <View style={styles.stickySearch}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={22} color={colors.searchIcon} />
          <TextInput accessibilityLabel={t('Search Services and Providers')} onChangeText={setQuery} placeholder={t('Search services, providers and more')} placeholderTextColor={colors.placeholder} returnKeyType="search" style={[styles.searchInput, rtl && styles.rtlInput]} value={query} />
          {query.length > 0 ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('Clear Search')} hitSlop={8} onPress={() => setQuery('')} style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}>
              <Ionicons name="close-circle" size={20} color={colors.searchIcon} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={styles.content}>
        {loading ? <HomeSkeleton bannerHeight={bannerHeight} categoryColumns={categoryColumns} featuredCardWidth={featuredCardWidth} /> : error ? <View style={styles.errorCard}>
          <Ionicons name={error.signIn ? 'person-circle-outline' : 'cloud-offline-outline'} size={32} color={BLUE} accessible={false} />
          <Text accessibilityRole="alert" style={styles.errorTitle}>{error.signIn ? t('Your session expired') : t('We couldn’t load Home')}</Text>
          <Text style={styles.errorText}>{t(error.message)}</Text>
          <Pressable accessibilityRole="button" onPress={() => error.signIn ? router.replace('/sign-in') : void load(true)}
            style={({ pressed }) => [styles.retryButton, pressed && styles.retryPressed]}>
            <Text style={styles.retryText}>{error.signIn ? t('Sign in') : t('Try again')}</Text>
          </Pressable>
        </View> : <>
          {query ? <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{t('Search Results')}</Text><Text style={styles.resultCount}>{t('{count} found', { count: filteredServices.length })}</Text></View> : null}
          {query ? <View style={styles.searchResults}>{filteredServices.map(service => <ServiceListingCard key={service.id} service={service} onPress={() => openService(service)} />)}{!filteredServices.length ? <View style={styles.emptyCard}><Text style={styles.emptyTitle}>{t('No Matches')}</Text><Text style={styles.emptyText}>{t('No services match that search.')}</Text></View> : null}</View> : <>
            {banners.length ? <><Animated.ScrollView ref={bannerRef} contentContainerStyle={styles.bannerRail} decelerationRate="fast" horizontal onMomentumScrollEnd={onBannerSettled} onScrollEndDrag={onBannerSettled} onScrollBeginDrag={() => { if (autoPlayRef.current) clearTimeout(autoPlayRef.current) }} onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: bannerScrollX } } }], { useNativeDriver: true })} pagingEnabled={false} scrollEventThrottle={16} showsHorizontalScrollIndicator={false} snapToInterval={bannerWidth + 12} snapToAlignment="start">{banners.map(banner => <BannerCard key={banner.id} banner={banner} height={bannerHeight} width={bannerWidth} onPress={() => openBanner(banner)} />)}</Animated.ScrollView><View accessibilityLabel={t('Banner {number} of {count}', { number: activeBanner + 1, count: banners.length })} style={[styles.indicators, { width: banners.length * 32 - 8 }]}>{banners.map(banner => <View key={banner.id} style={styles.indicator} />)}{banners.length > 1 ? <Animated.View style={[styles.indicatorActive, { transform: [{ translateX: bannerScrollX.interpolate({ inputRange: banners.map((_, index) => index * (bannerWidth + 12)), outputRange: banners.map((_, index) => index * 32), extrapolate: 'clamp' }) }] }]} /> : <View style={styles.indicatorActive} />}</View></> : <View style={styles.emptyCard}><Text style={styles.emptyText}>{t('No featured banners are currently available.')}</Text></View>}
            {activeBooking ? <HomeBookingCard booking={activeBooking} /> : null}
            {lastBooking && repeatTarget ? <Pressable accessibilityRole="button" accessibilityLabel={t('Book again, {service}', { service: lastBooking.service })}
              onPress={() => router.push(repeatTarget)} style={({ pressed }) => [styles.repeat, pressed && styles.pressed]}>
              <View style={styles.repeatIcon}><Ionicons name="repeat" size={22} color={BLUE} /></View>
              <View style={styles.repeatCopy}>
                <Text style={styles.repeatLabel}>{t('Book again')}</Text>
                <Text numberOfLines={1} style={styles.repeatTitle}>{lastBooking.service}</Text>
                <Text numberOfLines={1} style={styles.repeatProvider}>{lastBooking.provider}</Text>
              </View>
              <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={18} color={BLUE} />
            </Pressable> : null}
            <View style={styles.categorySection}>
              <CategoryBrowser categories={categories} categoryId={category?.id} onSelect={browseProviders}
                onMore={() => browseProviders(category?.id, true)} />
            </View>
            {category ? providerCards : null}
            {featured.length ? <>
              <View style={styles.sectionHeader}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>{t('Featured services')}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={t('Browse featured services')}
                  onPress={() => router.push('/featured-services')}
                  style={({ pressed }) => [styles.browseFeatured, pressed && styles.pressed]}>
                  <Text style={styles.browseFeaturedLabel}>{t('Browse all')}</Text>
                  <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={14} color={INK} accessible={false} />
                </Pressable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.discoveryRail}>
                {featured.map(service => <ServiceListingCard key={service.id} service={service}
                  width={featuredCardWidth} onPress={() => openFeaturedService(service)} />)}
              </ScrollView>
            </> : null}
            {!category ? providerCards : null}
            {visibleDeals.length ? <>
              <View style={styles.sectionHeader}><Text accessibilityRole="header" style={styles.sectionTitle}>{t('Deals for you')}</Text></View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.discoveryRail}>
                {visibleDeals.map(deal => <ServiceListingCard key={deal.promoCodeId} deal={deal} service={deal.service}
                  onPress={() => openService(deal.service, deal)} />)}
              </ScrollView>
            </> : null}
          </>}
        </>}
      </View>
    </Animated.ScrollView>
    {renderLocationSheet()}
    {isFocused && !loading && !error && !query && locationSheet === 'closed' ? <LaunchPoster key={`${session}:${language}`} /> : null}
    {!nativeCartDock ? <CartPill vendorId={activeCheckout} active={isFocused} /> : null}
  </SafeAreaView>
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 },
  scrollContent: { paddingBottom: space.xxxl },
  topHeader: { alignItems: 'center', backgroundColor: colors.background, flexDirection: 'row', justifyContent: 'space-between', paddingBottom: space.md, paddingHorizontal: space.lg, paddingTop: space.md },
  locationButton: { flex: 1, justifyContent: 'center', marginEnd: space.md, minHeight: touch.min, minWidth: 0 },
  locationTagRow: { flexDirection: 'row' },
  locationTag: { backgroundColor: colors.tagBackground, borderRadius: radius.sm, color: INK, flexShrink: 1, fontSize: 12, fontWeight: '600', lineHeight: 16, overflow: 'hidden', paddingHorizontal: space.sm, paddingVertical: 3 },
  locationAddressRow: { alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: 6 },
  locationAddress: { color: INK, flex: 1, fontSize: 18, fontWeight: '600', lineHeight: 24 },
  notificationButton: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.notificationBorder, borderRadius: radius.lg, borderWidth: 1, height: 48, justifyContent: 'center', width: 48 },
  unreadDot: { backgroundColor: colors.unread, borderColor: colors.white, borderRadius: 6, borderWidth: 2, height: 12, position: 'absolute', end: 8, top: 8, width: 12 },
  stickySearch: { backgroundColor: colors.background, paddingBottom: space.md, paddingHorizontal: space.lg, paddingTop: space.xs },
  searchBox: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.searchBorder, borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', height: 52, paddingHorizontal: space.lg },
  searchInput: { color: INK, flex: 1, fontSize: 15, fontWeight: '400', lineHeight: 20, marginStart: 10, paddingVertical: 0 },
  rtlInput: { textAlign: 'right' },
  clearButton: { alignItems: 'center', height: touch.min, justifyContent: 'center', marginStart: space.xs, width: touch.min },
  content: { alignSelf: 'center', maxWidth: 1100, paddingHorizontal: space.lg, width: '100%' },
  skeletonPage: { paddingTop: 0 },
  skeletonBlock: { backgroundColor: colors.skeleton },
  skeletonBanner: { borderRadius: radius.xxl, width: '100%' },
  skeletonDots: { alignSelf: 'center', flexDirection: 'row', gap: space.sm, marginTop: space.md },
  skeletonDot: { borderRadius: radius.xs, height: 6, width: 24 },
  skeletonTitle: { borderRadius: radius.sm, height: 22, marginBottom: space.md, marginTop: space.xxl, width: '56%' },
  skeletonCategory: { alignItems: 'center' },
  skeletonCategoryArt: { borderRadius: radius.md, height: 62, width: 76 },
  skeletonCaption: { borderRadius: 6, height: 12, marginTop: space.sm, width: 56 },
  skeletonFeaturedCard: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.card },
  skeletonFeaturedImage: { width: '100%', aspectRatio: 1.7 },
  skeletonFeaturedCopy: { padding: space.md, minHeight: 105 },
  skeletonFeaturedName: { borderRadius: radius.xs, height: 17, width: '80%' },
  skeletonBusiness: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 75, backgroundColor: colors.card,
    borderColor: colors.sheetDivider, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.md },
  skeletonBusinessImage: { borderRadius: radius.md, height: 48, width: 48 },
  errorCard: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.cardBorderSoft, borderRadius: radius.xxl, borderWidth: 1, marginTop: space.lg, paddingHorizontal: space.xxl, paddingVertical: 28 },
  errorTitle: { color: INK, fontSize: 18, fontWeight: '800', lineHeight: 24, marginTop: space.md },
  errorText: { color: MUTED, fontSize: 14, fontWeight: '500', lineHeight: 21, marginTop: space.sm, textAlign: 'center' },
  retryButton: { alignItems: 'center', backgroundColor: BLUE, borderRadius: radius.md, justifyContent: 'center', marginTop: space.xl, minHeight: touch.min, minWidth: 120, paddingHorizontal: space.xl, paddingVertical: space.md },
  retryPressed: { opacity: 0.85 },
  retryText: { color: colors.white, fontSize: 15, fontWeight: '700' },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm,
    justifyContent: 'space-between', marginBottom: space.sm, marginTop: space.lg, minHeight: touch.min },
  sectionTitle: { color: INK, flexShrink: 1, fontSize: 20, fontWeight: '800', letterSpacing: -0.3, lineHeight: 26 },
  browseFeatured: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: touch.min,
    paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: '#f1efeb' },
  browseFeaturedLabel: { color: INK, fontSize: 14, fontWeight: '700' },
  resultCount: { color: MUTED, fontSize: 13, fontWeight: '700', lineHeight: 18 },
  bannerRail: { gap: space.md, paddingBottom: 2 },
  banner: { backgroundColor: INK, borderRadius: radius.xxl, overflow: 'hidden' },
  bannerImage: { height: '100%', width: '100%' },
  bannerFallback: { alignItems: 'flex-start', backgroundColor: colors.bannerFallback, flex: 1, justifyContent: 'flex-end', padding: space.xxl },
  bannerFallbackTitle: { color: colors.white, fontSize: 24, fontWeight: '800', lineHeight: 30 },
  indicators: { alignSelf: 'center', flexDirection: 'row', gap: space.sm, marginTop: space.md, position: 'relative' },
  indicator: { backgroundColor: '#c3d1e5', borderRadius: radius.xs, height: 6, width: 24 },
  indicatorActive: { backgroundColor: BLUE, borderRadius: radius.xs, height: 6, left: -4, position: 'absolute', width: 32 },
  discoveryRail: { flexDirection: 'row', gap: space.md, paddingBottom: space.xs },
  categorySection: { marginTop: space.lg },
  providerList: { gap: space.sm },
  repeat: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.categoryTint,
    borderRadius: radius.lg, marginTop: space.lg, padding: space.md, minHeight: 72 },
  repeatIcon: { width: 42, height: 42, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  repeatCopy: { flex: 1, gap: 2 },
  repeatLabel: { color: BLUE, fontSize: 12, fontWeight: '700' },
  repeatTitle: { color: INK, fontSize: 15, fontWeight: '700' },
  repeatProvider: { color: MUTED, fontSize: 12, fontWeight: '500' },
  searchResults: { gap: space.md },
  emptyCard: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.cardBorder, borderRadius: radius.xxl, borderWidth: 1, paddingHorizontal: space.xxl, paddingVertical: 28 },
  emptyTitle: { color: INK, fontSize: 16, fontWeight: '700', lineHeight: 22, marginBottom: 6 },
  emptyText: { color: MUTED, fontSize: 14, fontWeight: '500', lineHeight: 21, textAlign: 'center' },
  locationSheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, height: '76%', paddingHorizontal: space.xl, paddingTop: space.md },
  sheetHandle: { alignSelf: 'center', backgroundColor: colors.sheetHandle, borderRadius: radius.xs, height: 5, marginBottom: space.xl, width: 44 },
  sheetScroll: { paddingBottom: space.xxl },
  sheetHeader: { alignItems: 'center', flexDirection: 'row', marginBottom: space.xl },
  sheetTitle: { color: INK, fontSize: 24, fontWeight: '700', letterSpacing: -0.4, lineHeight: 30 },
  locationRow: { alignItems: 'center', borderBottomColor: colors.sheetDivider, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 64, paddingVertical: space.lg },
  locationRowMain: { alignItems: 'center', flex: 1, flexDirection: 'row', minWidth: 0 },
  addressIcon: { alignItems: 'center', height: 36, justifyContent: 'center', width: 36 },
  addressCopy: { flex: 1, marginHorizontal: space.md, minWidth: 0 },
  addressTitle: { color: INK, fontSize: 16, fontWeight: '600', lineHeight: 22 },
  addressText: { color: MUTED, fontSize: 14, fontWeight: '400', lineHeight: 20, marginTop: space.xs },
  editButton: { alignItems: 'center', height: touch.min, justifyContent: 'center', width: touch.min },
  locationsTitle: { color: INK, fontSize: 22, fontWeight: '700', lineHeight: 28, marginBottom: space.lg, marginTop: space.xxxl },
  addAddress: { alignItems: 'center', borderBottomColor: colors.sheetDivider, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.lg, minHeight: 56, paddingBottom: space.xl, paddingTop: space.md },
  addAddressText: { color: BLUE, fontSize: 16, fontWeight: '600' },
  emptyLocation: { color: MUTED, fontSize: 14, fontWeight: '500', lineHeight: 21, paddingVertical: space.md },
  pressed: { opacity: 0.72 },
})
