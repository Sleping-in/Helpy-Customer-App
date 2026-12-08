import { appText, currentAppLanguage, useAppLanguage, type AppLanguage } from '../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { Link, router, useIsFocused, useLocalSearchParams, useNavigation, type NativeStackNavigationProp } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Alert, Image, Keyboard, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { getBusinessDetails, getCachedHomeBusiness, type BusinessDetails, type BusinessService, type BusinessServiceGroup } from '../lib/helpy-api'
import { colors, radius, space, touch } from '../lib/theme'
import { BusinessLogo } from '../components/BusinessLogo'
import { defaultDiscoveryFilter, DiscoveryFilters, orderByPrice, priceMatches, type DiscoveryFilter } from '../components/DiscoveryFilters'
import { useReducedMotion } from '../components/auth/useReducedMotion'
import { BookingSheet } from '../components/booking/BookingSheet'
import { goBack } from '../components/booking/BookingUI'
import { CartPill } from '../components/booking/CartPill'
import { ServiceTypeTag, serviceTypeLabel } from '../components/ServiceTypeTag'
import { StorefrontCategoryRail } from '../components/StorefrontCategoryRail'
import { changeQuantity, money, restoreCheckout, useCheckoutLines } from '../lib/booking'
import { useSavedBusinesses } from '../lib/use-saved-businesses'

const PREVIEW_LIMIT = 3
const TILE_ASPECT_RATIO = 1.6
const SURFACE = '#f5f2ed'
const STOREFRONT_PREVIEW_AGE = 60000
const COMPACT_HEADER_HEIGHT = touch.min + space.sm

type Photo = { uri: string; width: number; height: number }
type Storefront = {
  business: BusinessDetails
  previews: Map<number, Photo | undefined>
  cover?: Photo
}

let recentStorefront: { storefront: Storefront; language: AppLanguage; loadedAt: number } | undefined

function readStorefrontPreview(id: number, language: AppLanguage) {
  if (recentStorefront?.storefront.business.id === id && recentStorefront.language === language
    && Date.now() - recentStorefront.loadedAt < STOREFRONT_PREVIEW_AGE) {
    return recentStorefront.storefront
  }
}

async function loadStorefront(vendorId: number, sectionOnly: boolean, language: AppLanguage): Promise<Storefront> {
  const business = await getBusinessDetails(vendorId, language)
  const previews = new Map<number, Photo | undefined>()
  if (sectionOnly) return { business, previews }

  const pending = new Map<string, Promise<Photo | undefined>>()
  const deadline = Date.now() + 2500
  function checkPhoto(uri: string) {
    const existing = pending.get(uri)
    if (existing) return existing

    const check = new Promise<Photo | undefined>(resolve => {
      const timeLeft = deadline - Date.now()
      if (timeLeft <= 0) { resolve(undefined); return }
      const timer = setTimeout(() => resolve(undefined), timeLeft)
      Image.getSize(uri, (width, height) => {
        clearTimeout(timer)
        resolve(width > 0 && height > 0 ? { uri, width, height } : undefined)
      }, () => {
        clearTimeout(timer)
        resolve(undefined)
      })
    })
    pending.set(uri, check)
    return check
  }

  const previewServices = business.groups.flatMap(group => group.services.slice(0, PREVIEW_LIMIT))
  const firstPhoto = async (service: BusinessService) => {
    for (const uri of service.photos) {
      const photo = await checkPhoto(uri)
      if (photo) return photo
    }
  }
  const [photos, alternates] = await Promise.all([
    Promise.all(previewServices.map(firstPhoto)),
    Promise.all((previewServices[0]?.photos.slice(1, 4) || []).map(checkPhoto)),
  ])
  previewServices.forEach((service, index) => previews.set(service.serviceVendorMapId, photos[index]))
  const cover = [...alternates, ...photos].find(photo =>
    photo && photo.uri !== business.image && photo.width >= 375 && photo.width / photo.height >= 1.4
  )
  return { business, previews, cover }
}

function ServiceLink({ service, photo, children }: {
  service: BusinessService
  photo?: string
  children: ReactNode
}) {
  const { t } = useAppLanguage()
  const typeLabel = serviceTypeLabel(service.bookingTypeId)
  return <Link href={serviceDetailHref(service, photo)} asChild push>
    <Pressable accessibilityRole="button"
      accessibilityLabel={[service.name, typeLabel && t(typeLabel), priceLabel(service.price)].filter(Boolean).join(', ')}
      onPress={Keyboard.dismiss}
      style={({ pressed }) => pressed && styles.pressed}>
      {children}
    </Pressable>
  </Link>
}

function serviceDetailHref(service: BusinessService, photo?: string) {
  return { pathname: '/service-detail', params: {
    serviceVendorMapId: String(service.serviceVendorMapId), name: service.name, returnTo: 'storefront', photo,
  } } as const
}

function QuickAdd({ service, photo }: { service: BusinessService; photo?: string }) {
  const { t } = useAppLanguage()
  const lines = useCheckoutLines(service.vendorId)
  const existing = lines.find(line => line.service.serviceVendorMapId === service.serviceVendorMapId)
  const quantity = existing?.quantity ?? 0
  if (service.price <= 0) return null
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Add {service}', { service: service.name })}
    accessibilityValue={quantity ? { text: `${quantity} selected` } : undefined}
    onPress={() => changeQuantity({ ...service, image: photo || existing?.service.image || service.image }, 1)}
    style={({ pressed }) => [styles.quickAddTouch, pressed && styles.pressed]}>
    <View style={[styles.quickAdd, quantity > 0 && styles.quickAddSelected]}>
      {quantity > 1 ? <Text style={styles.quantity}>{quantity}</Text>
        : <Ionicons name={quantity ? 'checkmark' : 'add'} size={21} color={quantity ? colors.white : colors.ink} />}
    </View>
  </Pressable>
}

function priceLabel(price: number) {
  return price > 0 ? money(price) : appText(currentAppLanguage(), 'Price on request')
}

function BackButton({ onPhoto = false }: { onPhoto?: boolean }) {
  const { t, rtl } = useAppLanguage()
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={t('Go back')}
    onPress={goBack}
    style={[styles.back, onPhoto && styles.controlOnPhoto]}
  >
    <Ionicons name={rtl ? 'arrow-forward' : 'arrow-back'} size={23} color={colors.ink} />
  </Pressable>
}

function BusinessIdentity({ business, onAbout, loading = false }: {
  business: Pick<BusinessDetails, 'image' | 'name' | 'category' | 'rating'>
  onAbout?: () => void
  loading?: boolean
}) {
  const { t, rtl } = useAppLanguage()
  return <View style={styles.identity}>
    <BusinessLogo name={business.name} uri={business.image} />
    <View style={styles.serviceCopy}>
      <Text accessibilityRole="header" style={styles.businessName}>{business.name}</Text>
      <View style={[styles.metadata, loading && styles.placeholderMetadata]}>
        {business.category !== t('Services') ? <Text style={styles.category}>{business.category}</Text> : null}
        {business.rating > 0 ? <View style={styles.rating} accessibilityLabel={t('Rated {rating} out of 5', { rating: business.rating.toFixed(1) })}>
          <Ionicons name="star" size={15} color={colors.star} />
          <Text style={styles.ratingText}>{business.rating.toFixed(1)}</Text>
        </View> : null}
        {onAbout ? <Pressable accessibilityRole="button" accessibilityLabel={t('About {provider}', { provider: business.name })}
          style={styles.aboutLink} onPress={onAbout}>
          <Text style={styles.aboutLinkText}>{t('About')}</Text>
          <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={14} color={colors.white} />
        </Pressable> : null}
      </View>
    </View>
  </View>
}

function ServiceRow({ service, photos }: { service: BusinessService; photos: string[] }) {
  const [failed, setFailed] = useState<string[]>([])
  const uri = photos.find(photo => !failed.includes(photo))
  return <View style={styles.rowContainer}>
    <View style={styles.rowLink}>
      <ServiceLink service={service} photo={uri}>
        <View style={styles.serviceRow}>
          {uri ? <Image source={{ uri }} style={styles.thumbnail} onError={() => setFailed(previous => [...previous, uri])} /> : null}
          <View style={styles.serviceCopy}>
            <Text style={styles.serviceName}>{service.name}</Text>
            <Text style={styles.price}>{priceLabel(service.price)}</Text>
            <ServiceTypeTag bookingTypeId={service.bookingTypeId} style={styles.serviceType} />
          </View>
        </View>
      </ServiceLink>
    </View>
    <QuickAdd service={service} photo={uri} />
  </View>
}

type FeaturedRow = { id: number; ref: RefObject<View | null>; onLayout: () => void }

function ServiceRows({ services, photosFor, featuredRow }: {
  services: BusinessService[]; photosFor: (service: BusinessService) => string[]; featuredRow?: FeaturedRow
}) {
  return <View style={styles.rows}>
    {services.map((service, index) => {
      const target = featuredRow?.id === service.serviceVendorMapId ? featuredRow : undefined
      return <View key={service.serviceVendorMapId} ref={target?.ref} onLayout={target?.onLayout}
        collapsable={target ? false : undefined} style={target ? styles.featuredRow : undefined}>
        {index > 0 ? <View style={styles.divider} /> : null}
        <ServiceRow service={service} photos={photosFor(service)} />
      </View>
    })}
  </View>
}

function ServiceGroup({ group, storefront, failedPhotos, onPhotoError, onPosition, width, listOnly, featuredRow }: {
  group: BusinessServiceGroup
  storefront: Storefront
  failedPhotos: ReadonlySet<string>
  onPhotoError: (uri: string) => void
  onPosition: (y: number) => void
  width: number
  listOnly: boolean
  featuredRow?: FeaturedRow
}) {
  const preview = group.services.slice(0, PREVIEW_LIMIT)
  const photos = preview.map(service => storefront.previews.get(service.serviceVendorMapId)?.uri || '')
  const showTiles = !listOnly && !featuredRow && preview.length >= 2 && photos.every(uri => uri && !failedPhotos.has(uri))
  const rows = showTiles ? group.services.slice(preview.length) : group.services
  const tileWidth = (width - 2 * space.lg - 8 - (preview.length > 2 ? 6 : 0)) / 2

  return <View style={styles.section} onLayout={event => onPosition(event.nativeEvent.layout.y)}>
    <View style={styles.sectionHeader}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{group.name}</Text>
    </View>
    {showTiles ? <ScrollView
      horizontal
      scrollEnabled={preview.length > 2}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.shelf}
    >
      {preview.map((service, index) => <View key={service.serviceVendorMapId} style={[styles.tile, { width: tileWidth }]}>
        <ServiceLink service={service} photo={photos[index]}>
          <Image source={{ uri: photos[index] }} style={styles.tilePhoto} onError={() => onPhotoError(photos[index])} />
          <View style={styles.tileCopy}>
            <Text numberOfLines={2} style={styles.serviceName}>{service.name}</Text>
            <Text style={styles.price}>{priceLabel(service.price)}</Text>
            <ServiceTypeTag bookingTypeId={service.bookingTypeId} style={styles.serviceType} />
          </View>
        </ServiceLink>
        <View style={[styles.tileAdd, { top: Math.round(tileWidth / TILE_ASPECT_RATIO) - 46 }]}>
          <QuickAdd service={service} photo={photos[index]} />
        </View>
      </View>)}
    </ScrollView> : null}
    {rows.length ? <View style={[styles.sectionInset, showTiles && styles.afterShelf]}>
      <ServiceRows services={rows} featuredRow={featuredRow} photosFor={service => {
        const uri = storefront.previews.get(service.serviceVendorMapId)?.uri
        return [...new Set([uri, ...service.photos])].filter((photo): photo is string => !!photo && !failedPhotos.has(photo))
      }} />
    </View> : null}
  </View>
}

function StorefrontLoading({ section }: { section: boolean }) {
  const { t } = useAppLanguage()
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={t('Loading services')}>
    {!section ? <>
      <View style={styles.panel}>
        <View style={[styles.search, styles.placeholder]} />
        <View style={styles.placeholderRail}>
          <View style={[styles.placeholder, styles.placeholderChip]} />
          <View style={[styles.placeholder, styles.placeholderChip]} />
        </View>
      </View>
      <View style={styles.sectionHeader}><View style={[styles.placeholder, styles.placeholderTitle]} /></View>
    </> : null}
    {!section ? <View style={styles.placeholderCards}>
      {[0, 1].map(index => <View key={index} style={[styles.tile, styles.placeholderCard]}>
        <View style={[styles.tilePhoto, styles.placeholder]} />
        <View style={styles.tileCopy}><View style={[styles.placeholder, styles.placeholderLine]} /></View>
      </View>)}
    </View> : <View style={styles.sectionInset}>
      <View style={styles.rows}>
        {[0, 1, 2].map(index => <View key={index} style={styles.serviceRow}>
          <View style={[styles.thumbnail, styles.placeholder]} />
          <View style={styles.serviceCopy}><View style={[styles.placeholder, styles.placeholderLine]} /></View>
        </View>)}
      </View>
    </View>}
  </View>
}

export default function BusinessDetailScreen() {
  const { t, direction, language, rtl } = useAppLanguage()
  const { vendorId, sectionId, sectionName, entry, browse, featuredServiceId, repeatServices } = useLocalSearchParams<{
    vendorId?: string; sectionId?: string; sectionName?: string; entry?: string; browse?: string; featuredServiceId?: string
    repeatServices?: string
  }>()
  const businessId = Number(vendorId)
  const sectionOnly = sectionId !== undefined
  const requestedServiceId = Number(featuredServiceId)
  const featuredId = !sectionOnly && Number.isSafeInteger(requestedServiceId) && requestedServiceId > 0 ? requestedServiceId : undefined
  const navigation = useNavigation<NativeStackNavigationProp<{ 'business-detail': undefined }>>()
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const isFocused = useIsFocused()
  const reduceMotion = useReducedMotion()
  const savedBusinesses = useSavedBusinesses()
  const [storefront, setStorefront] = useState(() => readStorefrontPreview(businessId, language))
  const [loading, setLoading] = useState(() => !readStorefrontPreview(businessId, language))
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [repeatNotice, setRepeatNotice] = useState('')
  const [showAbout, setShowAbout] = useState(false)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState(defaultDiscoveryFilter)
  const [activeCategory, setActiveCategory] = useState<number>()
  const [railPinned, setRailPinned] = useState(false)
  const [scrolledPastCover, setScrolledPastCover] = useState(false)
  const [failedPhotos, setFailedPhotos] = useState<ReadonlySet<string>>(() => new Set())
  const [entered, setEntered] = useState(false)
  const [laidOutServiceId, setLaidOutServiceId] = useState<number>()
  const request = useRef(0)
  const scroll = useRef<ScrollView>(null)
  const coverBottom = useRef(0)
  const serviceList = useRef<View>(null)
  const featuredServiceRow = useRef<View>(null)
  const openedServiceId = useRef<number>(undefined)
  const restoredBooking = useRef<string>(undefined)
  const serviceListTop = useRef(0)
  const sectionOffsets = useRef<Record<number, number>>({})
  const railLayout = useRef<{ y: number; height: number } | undefined>(undefined)
  const scrollMetrics = useRef({ y: 0, height: 0, contentHeight: 0 })
  const categoryJump = useRef<number | undefined>(undefined)

  const refresh = useCallback(async (showSpinner = false) => {
    const current = ++request.current
    setRefreshing(showSpinner)
    setError('')
    try {
      const result = await loadStorefront(businessId, sectionOnly, language)
      if (current === request.current) {
        if (!sectionOnly) recentStorefront = { storefront: result, language, loadedAt: Date.now() }
        setFailedPhotos(new Set())
        setStorefront(result)
      }
    } catch (reason) {
      if (current === request.current) setError(reason instanceof Error ? reason.message : 'Unable to load this business.')
    } finally {
      if (current === request.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [businessId, language, sectionOnly])

  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0)
    return () => { clearTimeout(timer); request.current += 1 }
  }, [refresh])

  const business = storefront?.business
  useEffect(() => {
    if (!repeatServices || sectionOnly || !business || business.id !== businessId || loading || error) return
    const key = business.id + '/' + repeatServices
    if (restoredBooking.current === key) return
    const timer = setTimeout(() => {
      restoredBooking.current = key
      const result = restoreCheckout(business.id, business.groups.flatMap(group => group.services), repeatServices)
      setRepeatNotice(result === 'cart-exists' ? 'You already have a cart for this provider. Review it before booking again.'
        : result === 'unavailable' ? 'Some services from your previous booking are unavailable. Choose from the current menu.' : '')
    }, 0)
    return () => clearTimeout(timer)
  }, [business, businessId, error, loading, repeatServices, sectionOnly])
  const previewBusiness = loading && !sectionOnly ? getCachedHomeBusiness(businessId) : undefined
  const titleBusiness = business ?? previewBusiness
  const showHero = !sectionOnly && Boolean(titleBusiness || loading)
  const section = business?.groups.find(group => group.id === Number(sectionId))
  const bannerUri = business?.storefrontBanner
  const coverUri = [bannerUri, storefront?.cover?.uri].find(uri => uri && !failedPhotos.has(uri))
  const contentWidth = width - insets.left - insets.right
  const coverHeight = Math.round(Math.min(contentWidth, 520) * (coverUri && coverUri === bannerUri ? 9 / 16 : 0.87))
  const onPhotoError = (uri: string) => setFailedPhotos(previous => new Set(previous).add(uri))
  const query = search.trim().toLocaleLowerCase()
  const groups = business?.groups ?? []
  const filtering = filter.budget !== 'any' || filter.sort !== 'default'
  const visibleGroups = query || filtering ? groups.map(group => ({
    ...group,
    services: orderByPrice(group.services.filter(service => priceMatches(service.price, filter.budget)
      && `${service.name} ${service.description} ${group.name}`.toLocaleLowerCase().includes(query)), filter.sort, service => service.price),
  })).filter(group => group.services.length > 0) : groups
  const saved = Boolean(business && savedBusinesses.ids.includes(String(business.id)))
  const selectedCategory = visibleGroups.some(group => group.id === activeCategory) ? activeCategory : visibleGroups[0]?.id
  const hasCategoryRail = !sectionOnly && !query && visibleGroups.length > 1
  const showPinnedRail = hasCategoryRail && railPinned
  const featuredGroup = featuredId === undefined ? undefined
    : groups.find(group => group.services.some(service => service.serviceVendorMapId === featuredId))
  const featuredService = featuredGroup?.services.find(service => service.serviceVendorMapId === featuredId)
  const featuredGroupId = featuredGroup?.id
  const featuredPhoto = featuredService && (storefront?.previews.get(featuredService.serviceVendorMapId)?.uri || featuredService.photos[0])

  useEffect(() => {
    if (featuredId === undefined) return
    // A cold deep link can start on this screen without an opening transition.
    const fallback = setTimeout(() => setEntered(true), 400)
    const unsubscribe = navigation.addListener('transitionEnd', ({ data }) => {
      if (!data.closing) {
        clearTimeout(fallback)
        setEntered(true)
      }
    })
    return () => { clearTimeout(fallback); unsubscribe() }
  }, [featuredId, navigation])

  useEffect(() => {
    if (!isFocused || (!entered && !reduceMotion) || loading || featuredId === undefined
      || laidOutServiceId !== featuredId || !featuredService || featuredGroupId === undefined || openedServiceId.current === featuredId) return
    const row = featuredServiceRow.current
    const list = serviceList.current
    if (!row || !list) return
    let active = true
    let frame: number | undefined
    function openDetail() {
      frame = requestAnimationFrame(() => {
        if (!active || !navigation.isFocused() || !featuredService) return
        openedServiceId.current = featuredId
        router.push(serviceDetailHref(featuredService, featuredPhoto))
      })
    }
    row.measureLayout(list, (_x, y) => {
      if (!active) return
      const { y: previous, height, contentHeight } = scrollMetrics.current
      const target = Math.max(0, serviceListTop.current + y - insets.top - COMPACT_HEADER_HEIGHT
        - (hasCategoryRail ? railLayout.current?.height ?? touch.min : 0) - space.sm)
      const offset = height && contentHeight ? Math.min(target, Math.max(0, contentHeight - height)) : target
      categoryJump.current = Math.abs(offset - previous) > 2 ? offset : undefined
      setActiveCategory(featuredGroupId)
      scroll.current?.scrollTo({ y: offset, animated: false })
      openDetail()
    }, openDetail)
    return () => { active = false; if (frame !== undefined) cancelAnimationFrame(frame) }
  }, [entered, featuredGroupId, featuredId, featuredPhoto, featuredService, hasCategoryRail, insets.top,
    isFocused, laidOutServiceId, loading, navigation, reduceMotion])

  function trackScroll(scrollOffsetChanged = false) {
    const { y, height, contentHeight } = scrollMetrics.current
    const pastCover = showHero && y + insets.top >= (coverBottom.current || coverHeight)
    setScrolledPastCover(pastCover)
    const viewportTop = y + insets.top + (pastCover ? COMPACT_HEADER_HEIGHT : 0)
    const rail = railLayout.current
    if (!hasCategoryRail || !rail) {
      setRailPinned(false)
      return
    }
    const pinned = pastCover && viewportTop >= rail.y - 1
    setRailPinned(pinned)
    if (categoryJump.current !== undefined) {
      if (Math.abs(y - categoryJump.current) <= 2) categoryJump.current = undefined
      return
    }
    // Adding a cart changes the viewport height without moving to another section.
    if (!scrollOffsetChanged && activeCategory !== undefined) return
    const top = viewportTop + (pinned ? rail.height : 0) + space.xs
    const atEnd = y > 2 && contentHeight > height + 2 && y + height >= contentHeight - 2
    let visible = visibleGroups[0].id
    for (const group of visibleGroups) {
      const start = sectionOffsets.current[group.id]
      if (start !== undefined && (atEnd || serviceListTop.current + start <= top)) visible = group.id
    }
    setActiveCategory(visible)
  }

  function onScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    const previousY = scrollMetrics.current.y
    const y = Math.max(0, nativeEvent.contentOffset.y)
    scrollMetrics.current = {
      y, height: nativeEvent.layoutMeasurement.height,
      contentHeight: nativeEvent.contentSize.height,
    }
    trackScroll(Math.abs(y - previousY) > 0.01)
  }

  function jumpToCategory(id: number) {
    Keyboard.dismiss()
    setActiveCategory(id)
    const offset = sectionOffsets.current[id]
    if (offset === undefined) return
    const { y: current, height, contentHeight } = scrollMetrics.current
    const target = serviceListTop.current + offset - insets.top - COMPACT_HEADER_HEIGHT - (railLayout.current?.height ?? touch.min)
    const y = Math.max(0, height ? Math.min(target, contentHeight - height) : target)
    categoryJump.current = Math.abs(y - current) > 2 ? y : undefined
    scroll.current?.scrollTo({ y, animated: !reduceMotion })
  }

  function updateSearch(value: string) {
    if (Boolean(value.trim()) !== Boolean(query)) {
      categoryJump.current = undefined
      setActiveCategory(undefined)
      setRailPinned(false)
    }
    setSearch(value)
  }

  function applyFilter(value: DiscoveryFilter) {
    categoryJump.current = undefined
    setActiveCategory(undefined)
    setRailPinned(false)
    setFilter(value)
  }

  const artwork = <View collapsable={false} style={{ width: '100%', height: coverHeight }}>
    {coverUri ? <Image source={{ uri: coverUri }} style={[StyleSheet.absoluteFill, styles.fillImage]} onError={() => onPhotoError(coverUri)} />
      : <View style={[StyleSheet.absoluteFill, styles.brandCover]}>
        <View style={styles.coverWave} />
        <View style={styles.coverHighlight} />
      </View>}
    <View style={[StyleSheet.absoluteFill, styles.photoScrim]} />
  </View>
  const hero = showHero ? <View
    style={[styles.cover, { minHeight: coverHeight, paddingTop: insets.top + space.xs }]}
    onLayout={event => { coverBottom.current = event.nativeEvent.layout.height; trackScroll() }}
    accessibilityElementsHidden={scrolledPastCover}
    importantForAccessibility={scrolledPastCover ? 'no-hide-descendants' : 'auto'}>
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {entry === 'home-card' && !reduceMotion ? <Link.AppleZoomTarget>{artwork}</Link.AppleZoomTarget> : artwork}
    </View>
    <View style={styles.coverControls}>
      <BackButton onPhoto />
      {business ? <Pressable accessibilityRole="button" accessibilityLabel={saved ? t('Remove {provider} from saved businesses', { provider: business.name }) : t('Save {provider}', { provider: business.name })}
        accessibilityState={{ selected: saved }} style={[styles.back, styles.controlOnPhoto]}
        onPress={() => void savedBusinesses.toggle(String(business.id)).catch(() => Alert.alert(t('Couldn’t save business'), t('Please try again.')))}>
        <Ionicons name={saved ? 'heart' : 'heart-outline'} size={23} color={saved ? colors.blue : colors.ink} />
      </Pressable> : null}
    </View>
    {titleBusiness ? <BusinessIdentity business={titleBusiness} loading={loading} onAbout={business?.about ? () => {
      Keyboard.dismiss()
      setShowAbout(true)
    } : undefined} /> : <View style={styles.identity}>
      <View style={[styles.placeholderAvatar, styles.placeholderOnPhoto]} />
      <View style={styles.serviceCopy}>
        <View style={[styles.placeholderTitle, styles.placeholder, styles.placeholderOnPhoto]} />
        <View style={[styles.placeholderLine, styles.placeholder, styles.placeholderSubtitle, styles.placeholderOnPhoto]} />
      </View>
    </View>}
  </View> : null

  return <View style={[styles.screen, { direction, paddingLeft: insets.left, paddingRight: insets.right }]}>
    {isFocused ? <StatusBar style={showHero && !scrolledPastCover ? 'light' : 'dark'} /> : null}
    {!showHero ? <View style={[styles.navigation, { paddingTop: insets.top }]}>
      <BackButton />
      {section || sectionName ? <Text accessibilityRole="header" numberOfLines={1} style={styles.navigationTitle}>{section?.name ?? sectionName}</Text>
        : <View style={styles.serviceCopy} />}
      {business && section ? <BusinessLogo name={business.name} uri={business.image} size={36} /> : <View style={styles.navigationEnd} />}
    </View> : null}

    <ScrollView
      ref={scroll}
      automaticallyAdjustContentInsets={false}
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      onLayout={event => {
        scrollMetrics.current.height = event.nativeEvent.layout.height
        trackScroll()
      }}
      onContentSizeChange={(_, height) => {
        scrollMetrics.current.contentHeight = height
        trackScroll()
      }}
      onScroll={onScroll}
      onScrollBeginDrag={() => { categoryJump.current = undefined }}
      scrollEventThrottle={16}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh(true)} tintColor={colors.blue} />}
      contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}
    >
      {hero}
      {loading ? <StorefrontLoading section={sectionOnly} /> : null}
      {error ? <View accessibilityRole="alert" style={styles.notice}>
        <Text style={styles.noticeTitle}>{t('Couldn’t load this business')}</Text>
        <Text style={styles.about}>{t(error)}</Text>
        <Pressable accessibilityRole="button" onPress={() => { if (!storefront) setLoading(true); void refresh() }} style={styles.retry}>
          <Text style={styles.clearLabel}>{t('Try again')}</Text>
        </Pressable>
      </View> : null}

      {storefront && business && sectionOnly ? <View style={styles.sectionPage}>
        {section ? <>
          <View style={styles.sectionSummary}>
            <Text style={styles.serviceName}>{business.name}</Text>
            <Text style={styles.about}>{section.services.length} {t('services')}</Text>
          </View>
          <ServiceRows services={section.services} photosFor={service => service.photos} />
        </> : <Text style={styles.about}>{t('This service section is no longer available.')}</Text>}
      </View> : null}

      {storefront && business && !sectionOnly ? <>
        <View style={styles.panel}>
          {featuredId !== undefined && !featuredService && !loading ? <Text style={styles.featuredUnavailable}>
            {t('This featured service is no longer available on the provider’s menu.')}
          </Text> : null}
          {repeatNotice ? <Text accessibilityLiveRegion="polite" style={styles.featuredUnavailable}>{t(repeatNotice)}</Text> : null}
          {groups.length ? <View style={styles.toolbar}>
            <View style={styles.search}>
              <Ionicons name="search-outline" size={21} color={colors.ink} />
              <TextInput accessibilityLabel={t('Search services')} placeholder={t('Search services')} placeholderTextColor={colors.muted}
                value={search} onChangeText={updateSearch} autoCorrect={false} returnKeyType="search"
                onSubmitEditing={Keyboard.dismiss} style={[styles.searchInput, rtl && { textAlign: 'right' }]} />
              {search ? <Pressable accessibilityRole="button" accessibilityLabel={t('Clear service search')}
                onPress={() => updateSearch('')} style={styles.clearSearch}>
                <Ionicons name="close-circle" size={21} color={colors.muted} />
              </Pressable> : null}
            </View>
            <DiscoveryFilters label={t('Filter services')} value={filter} onApply={applyFilter} />
          </View> : null}
        </View>
        {hasCategoryRail ? <View onLayout={event => { railLayout.current = event.nativeEvent.layout; trackScroll() }}>
          <StorefrontCategoryRail sections={visibleGroups} selected={selectedCategory} reduceMotion={reduceMotion}
            hidden={showPinnedRail} onJump={jumpToCategory} />
        </View> : null}
        <View ref={serviceList} collapsable={false} onLayout={event => { serviceListTop.current = event.nativeEvent.layout.y }}>
          {visibleGroups.map(group => <ServiceGroup
            key={group.id}
            group={group}
            storefront={storefront}
            failedPhotos={failedPhotos}
            onPhotoError={onPhotoError}
            onPosition={offset => { sectionOffsets.current[group.id] = offset }}
            width={contentWidth}
            listOnly={Boolean(query) || filtering}
            featuredRow={featuredId !== undefined && group.id === featuredGroupId ? {
              id: featuredId, ref: featuredServiceRow, onLayout: () => setLaidOutServiceId(featuredId),
            } : undefined}
          />)}
          {!visibleGroups.length ? <View style={styles.notice}>
            <Text style={styles.about}>{query || filtering ? t('No services match.') : t('No services are currently available.')}</Text>
            {query || filtering ? <Pressable accessibilityRole="button" style={styles.retry}
              onPress={() => { updateSearch(''); applyFilter(defaultDiscoveryFilter) }}>
              <Text style={styles.clearLabel}>{t('Clear search and filters')}</Text>
            </Pressable> : null}
          </View> : null}
        </View>
      </> : null}
    </ScrollView>
    {scrolledPastCover && titleBusiness ? <View style={[styles.pinnedRail, { start: insets.left, end: insets.right, paddingTop: insets.top }]}>
      <View style={styles.compactHeader}>
        <BackButton />
        <Text accessibilityRole="header" numberOfLines={1} style={styles.compactTitle}>{titleBusiness.name}</Text>
      </View>
      {showPinnedRail ? <View style={styles.pinnedRailContent}>
        <StorefrontCategoryRail pinned sections={visibleGroups} selected={selectedCategory} reduceMotion={reduceMotion} onJump={jumpToCategory} />
      </View> : null}
    </View> : null}
    <CartPill vendorId={businessId} browse={Boolean(browse)} active={isFocused} insetBottom />
    <BookingSheet title={showAbout && business?.about ? t('About {provider}', { provider: business.name }) : undefined} onClose={() => setShowAbout(false)}>
      <Text style={styles.about}>{business?.about}</Text>
    </BookingSheet>
  </View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  featuredRow: { backgroundColor: colors.categoryTint },
  featuredUnavailable: { color: colors.muted, fontSize: 14, lineHeight: 20, paddingBottom: space.md },
  navigation: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm },
  navigationTitle: { flex: 1, textAlign: 'center', color: colors.ink, fontWeight: '700', fontSize: 19 },
  navigationEnd: { width: touch.min },
  back: { width: touch.min, height: touch.min, borderRadius: radius.circle, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(16,32,68,0.08)' },
  controlOnPhoto: { backgroundColor: 'rgba(255,255,255,0.94)' },
  cover: { backgroundColor: '#0b1731', justifyContent: 'space-between', overflow: 'hidden' },
  brandCover: { backgroundColor: colors.blue, overflow: 'hidden' },
  coverWave: { position: 'absolute', width: '125%', height: '150%', end: '-58%', top: '-65%', borderRadius: 340, backgroundColor: 'rgba(255,255,255,0.13)', transform: [{ rotate: '-25deg' }] },
  coverHighlight: { position: 'absolute', width: '110%', height: '130%', end: '-52%', top: '-58%', borderRadius: 310, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', transform: [{ rotate: '-25deg' }] },
  photoScrim: { experimental_backgroundImage: 'linear-gradient(to bottom, rgba(10,20,40,0.32) 0%, rgba(10,20,40,0) 30%, rgba(10,20,40,0.12) 57%, #0b1731 100%)' },
  coverControls: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.lg },
  panel: { marginTop: -space.lg, minHeight: radius.xxl, paddingTop: space.sm, backgroundColor: colors.white, borderTopStartRadius: radius.xxl, borderTopEndRadius: radius.xxl },
  identity: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xl + space.xs },
  fillImage: { width: '100%', height: '100%' },
  businessName: { color: colors.white, fontSize: 27, fontWeight: '800', letterSpacing: -0.5 },
  metadata: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm },
  category: { color: colors.white, fontSize: 14, flexShrink: 1 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  ratingText: { color: colors.white, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  aboutLink: { flexDirection: 'row', gap: 2, alignItems: 'center', minHeight: touch.min, paddingStart: space.xs },
  aboutLinkText: { color: colors.white, fontSize: 14, fontWeight: '700' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingStart: space.md,
    paddingEnd: space.sm, minHeight: 48, backgroundColor: SURFACE, borderRadius: radius.md },
  searchInput: { flex: 1, minHeight: 46, fontSize: 15, color: colors.ink },
  clearSearch: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  pinnedRail: { position: 'absolute', top: 0, zIndex: 10, backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider },
  compactHeader: { height: COMPACT_HEADER_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg },
  compactTitle: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: '800' },
  pinnedRailContent: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, gap: space.sm },
  section: { marginTop: space.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, marginHorizontal: space.lg, minHeight: touch.min },
  sectionTitle: { flexShrink: 1, color: colors.ink, fontSize: 22, fontWeight: '800', letterSpacing: -0.35 },
  clearLabel: { color: colors.blue, fontSize: 14, fontWeight: '700' },
  shelf: { paddingHorizontal: space.lg, gap: 8, alignItems: 'stretch' },
  tile: { backgroundColor: SURFACE, borderRadius: radius.md, overflow: 'hidden' },
  tilePhoto: { width: '100%', aspectRatio: TILE_ASPECT_RATIO },
  tileCopy: { paddingHorizontal: space.md, paddingVertical: 6, minHeight: 52 },
  rowContainer: { flexDirection: 'row', alignItems: 'center', paddingEnd: space.sm },
  rowLink: { flex: 1, minWidth: 0 },
  tileAdd: { position: 'absolute', end: space.xs },
  quickAddTouch: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  quickAdd: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  quickAddSelected: { backgroundColor: colors.blue },
  quantity: { color: colors.white, fontWeight: '800', fontSize: 14 },
  serviceName: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  price: { color: colors.ink, fontSize: 14, lineHeight: 20, marginTop: 2, fontVariant: ['tabular-nums'] },
  serviceType: { marginTop: space.xs },
  pressed: { opacity: 0.72 },
  sectionInset: { paddingHorizontal: space.lg },
  afterShelf: { marginTop: space.sm },
  rows: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: SURFACE },
  serviceRow: { minHeight: 66, alignItems: 'center', flexDirection: 'row', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  thumbnail: { width: 60, height: 54, borderRadius: radius.sm },
  serviceCopy: { flex: 1 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#dcd7cf', marginHorizontal: space.md },
  sectionPage: { marginHorizontal: space.lg, marginTop: space.lg },
  sectionSummary: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md, alignItems: 'center', marginBottom: space.md },
  about: { color: '#626e82', fontSize: 15, lineHeight: 22 },
  notice: { padding: space.xl, gap: space.sm },
  noticeTitle: { color: colors.ink, fontSize: 20, fontWeight: '700' },
  retry: { minHeight: touch.min, alignSelf: 'flex-start', justifyContent: 'center' },
  placeholder: { backgroundColor: colors.skeleton },
  placeholderOnPhoto: { backgroundColor: 'rgba(255,255,255,0.19)' },
  placeholderAvatar: { width: 64, height: 64, borderRadius: radius.lg, backgroundColor: colors.skeleton },
  placeholderMetadata: { minHeight: touch.min },
  placeholderSubtitle: { marginTop: space.sm },
  placeholderTitle: { width: 128, height: 19, borderRadius: radius.xs },
  placeholderLine: { width: '62%', height: 13, borderRadius: radius.xs },
  placeholderRail: { minHeight: touch.min, flexDirection: 'row', alignItems: 'center', gap: space.xl, paddingHorizontal: space.lg },
  placeholderChip: { width: 70, height: 13, borderRadius: radius.xs },
  placeholderCards: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg },
  placeholderCard: { flex: 1 },
})
