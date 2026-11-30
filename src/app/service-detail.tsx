import { Ionicons } from '@expo/vector-icons'
import { router, useIsFocused, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Animated, BackHandler, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { BookingButton, BookingFooter, BookingImage, RoundButton, goBack, ui } from '../components/booking/BookingUI'
import { SheetBackdrop, useSheetMotion } from '../components/BottomSheet'
import { ServiceTypeTag } from '../components/ServiceTypeTag'
import { useAppLanguage } from '../lib/app-language'
import { bookingNumber, changeQuantity, money, serviceMinutes, useCheckoutLines } from '../lib/booking'
import { getDealQuote, getServiceDetails, type DealQuote, type HomeService } from '../lib/helpy-api'
import { colors, radius, space } from '../lib/theme'
import { useFavoriteServices } from '../lib/use-favorite-services'

export default function ServiceDetailScreen() {
  const { direction, language, t } = useAppLanguage()
  const params = useLocalSearchParams<{ serviceVendorMapId?: string; name?: string; photo?: string; returnTo?: string;
    promoCodeId?: string; previewBranchId?: string; variesByBranch?: string }>()
  const id = Number(params.serviceVendorMapId)
  const promoId = Number(params.promoCodeId) || 0
  const previewBranch = Number(params.previewBranchId) || undefined
  const variesByBranch = params.variesByBranch === '1'
  const [service, setService] = useState<HomeService>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [dealRetry, setDealRetry] = useState(0)
  const [regularPrice, setRegularPrice] = useState(false)
  const [dealResult, setDealResult] = useState<{ key: string; quote?: DealQuote; error?: string }>()
  const [heroFailed, setHeroFailed] = useState(false)
  const adding = useRef(false)
  const afterDismiss = useRef<(() => void) | undefined>(undefined)
  const [closing, setClosing] = useState(false)
  const { animate, backdrop, translateY } = useSheetMotion()
  const { top } = useSafeAreaInsets()
  const { height, width } = useWindowDimensions()
  const isFocused = useIsFocused()
  const favorites = useFavoriteServices()
  const saved = favorites.data?.services.some(item => item.serviceVendorMapId === id) ?? false
  const lines = useCheckoutLines(service?.vendorId ?? 0)
  const minutes = service && serviceMinutes(service)
  const photo = !heroFailed && (params.photo || service?.image) || undefined
  const selected = lines.find(line => line.service.serviceVendorMapId === id)
  const wantsDeal = promoId > 0 && !regularPrice
  const dealKey = `${id}/${promoId}/${previewBranch}/${dealRetry}`
  const deal = wantsDeal && dealResult?.key === dealKey ? dealResult : undefined
  const selectedDeal = deal?.quote ?? (!wantsDeal && !regularPrice ? selected?.deal : undefined)
  const showFrom = deal?.quote ? variesByBranch : selected?.deal?.variesByBranch
  const dealPrice = selectedDeal && money(selectedDeal.price)
  const confirmPrice = dealPrice ? showFrom ? t('From {price}', { price: dealPrice }) : dealPrice : service && money(service.price)

  const close = useCallback((afterClose = goBack) => {
    if (afterDismiss.current) return
    afterDismiss.current = afterClose
    setClosing(true)
  }, [])

  useEffect(() => {
    return animate(!closing, closing ? () => afterDismiss.current?.() : undefined)
  }, [animate, closing])

  useEffect(() => {
    if (!isFocused) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true })
    return () => subscription.remove()
  }, [close, isFocused])

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      setError('')
      if (!Number.isSafeInteger(id) || id <= 0) {
        setError('This service is currently unavailable.')
        return
      }
      void getServiceDetails(id, language).then(item => {
        if (active) setService(item)
      }).catch(() => {
        if (active) setError('Couldn’t load this service. Try again.')
      })
    }, 0)
    return () => { active = false; clearTimeout(timer) }
  }, [id, language, retry])

  useEffect(() => {
    if (!service || service.serviceVendorMapId !== id || !wantsDeal) return
    let active = true
    void getDealQuote(id, promoId, previewBranch).then(quote => {
      if (active) setDealResult({ key: dealKey, quote })
    }).catch(cause => {
      if (active) setDealResult({ key: dealKey, error: cause instanceof Error ? cause.message : 'Couldn’t check the deal price.' })
    })
    return () => { active = false }
  }, [dealKey, id, previewBranch, promoId, service, wantsDeal])

  const hero = photo ? <View collapsable={false} style={[styles.hero, { height: Math.min(width * 0.63, height * 0.38) }]}>
    <BookingImage uri={photo} style={styles.photo} onError={() => setHeroFailed(true)} />
  </View> : null

  function selectService() {
    if (!service || !(service.price > 0) || !service.vendorId || (wantsDeal && !deal?.quote) || adding.current || afterDismiss.current) return
    adding.current = true
    const image = photo || selected?.service.image || service.image
    changeQuantity({ ...service, image }, selected ? 0 : 1,
      deal?.quote ? { ...deal.quote, variesByBranch } : regularPrice ? null : undefined)
    close(() => {
      if (['storefront', 'home', 'featured'].includes(params.returnTo ?? '') && router.canGoBack()) router.back()
      else router.replace({ pathname: '/business-detail', params: { vendorId: String(service.vendorId) } })
    })
  }

  async function toggleFavorite() {
    if (!service || favorites.loading || favorites.savingId) return
    if (favorites.error) {
      await favorites.load()
      return
    }
    if (!favorites.data?.accessToken) {
      Alert.alert(t('Sign in to save services'), undefined, [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Sign in'), onPress: () => close(() => router.replace('/sign-in')) },
      ])
      return
    }
    try {
      await favorites.change(service, !saved)
    } catch {
      Alert.alert(t('Couldn’t update favorites'), t('Try again'))
      void favorites.load()
    }
  }

  return <View style={[styles.screen, { paddingTop: top + space.md }]}>
    {isFocused ? <StatusBar style="light" /> : null}
    <SheetBackdrop opacity={backdrop} />
    <Pressable accessible={false} onPress={() => close()} style={StyleSheet.absoluteFill} />
    <Animated.View accessibilityViewIsModal onAccessibilityEscape={() => close()}
      style={[styles.sheet, { direction, transform: [{ translateY }] }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {hero}
        <View style={[styles.body, photo ? styles.overlap : styles.withoutImage]}>
          {service?.name || params.name ? <Text accessibilityRole="header" style={styles.title}>{service?.name || params.name}</Text> : null}
          {service ? <>
            <View style={styles.meta}>
              {selectedDeal ? <View style={styles.dealPrices}>
                <Text style={styles.price}>{confirmPrice}</Text>
                <Text style={styles.originalPrice} accessibilityLabel={`${t('Regular price')} ${money(selectedDeal.originalPrice)}`}>{money(selectedDeal.originalPrice)}</Text>
              </View> : wantsDeal ? <Text style={ui.copy}>{t(deal?.error ? 'Deal unavailable' : 'Checking deal price…')}</Text>
                : <Text style={styles.price}>{service.price > 0 ? money(service.price) : t('Price on request')}</Text>}
              {minutes ? <View style={styles.duration}>
                <Ionicons name="time-outline" size={20} color={colors.muted} />
                <Text style={ui.copy}>{bookingNumber(minutes, language)} {t('min')}</Text>
              </View> : null}
            </View>
            <ServiceTypeTag bookingTypeId={service.bookingTypeId} />
            {deal?.error ? <View style={styles.dealNotice}>
              <Text accessibilityRole="alert" style={ui.copy}>{t(deal.error)}</Text>
              <Pressable accessibilityRole="button" style={ui.linkButton} onPress={() => setDealRetry(value => value + 1)}>
                <Text style={ui.link}>{t('Try again')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={ui.linkButton} onPress={() => setRegularPrice(true)}>
                <Text style={ui.link}>{t('Use regular price')}</Text>
              </Pressable>
            </View> : null}
            {service.description ? <Text style={ui.copy}>{service.description}</Text> : null}
          </> : error ? <>
            <Text accessibilityRole="alert" style={ui.copy}>{t(error)}</Text>
            <Pressable accessibilityRole="button" style={ui.linkButton} onPress={() => setRetry(value => value + 1)}>
              <Text style={ui.link}>{t('Try again')}</Text>
            </Pressable>
          </> : <ActivityIndicator accessibilityLabel={t('Loading service')} color={colors.blue} />}
        </View>
      </ScrollView>
      <View style={styles.close}><RoundButton icon="close" label={t('Close service details')} onPress={() => close()} white /></View>
      {service?.vendorId ? <Pressable accessibilityRole="button"
        accessibilityLabel={t(saved ? 'Remove from favorites' : 'Add to favorites')}
        accessibilityState={{ selected: saved, busy: favorites.savingId === id }}
        disabled={favorites.loading || Boolean(favorites.savingId)} onPress={() => void toggleFavorite()}
        style={({ pressed }) => [styles.favorite, (pressed || favorites.loading || favorites.savingId === id) && styles.favoriteBusy]}>
        <Ionicons name={saved ? 'heart' : 'heart-outline'} size={22} color={saved ? colors.heart : colors.ink} accessible={false} />
      </Pressable> : null}
      {service && service.price > 0 && (!wantsDeal || deal?.quote) ? <BookingFooter>
        <BookingButton label={t(selected && deal?.quote && selected.deal?.promoCodeId !== promoId ? 'Apply deal' : selected ? 'Done' : 'Select a service')}
          amount={confirmPrice} onPress={selectService} />
      </BookingFooter> : null}
    </Animated.View>
  </View>
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  sheet: { flex: 1, backgroundColor: colors.white, borderTopStartRadius: 28, borderTopEndRadius: 28, overflow: 'hidden' },
  scroll: { flexGrow: 1 },
  hero: { width: '100%', backgroundColor: colors.serviceImageBackground },
  photo: { height: '100%', width: '100%' },
  close: { position: 'absolute', top: space.lg, start: space.lg },
  favorite: { position: 'absolute', top: space.lg, end: space.lg, width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  favoriteBusy: { opacity: 0.55 },
  body: { backgroundColor: colors.white, padding: space.xl, flex: 1, gap: space.md },
  withoutImage: { paddingTop: 78 },
  overlap: { marginTop: -space.lg, borderTopStartRadius: radius.xxl, borderTopEndRadius: radius.xxl },
  title: { color: colors.ink, fontSize: 29, fontWeight: '800', letterSpacing: -0.6 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md },
  price: { color: colors.ink, fontSize: 21, fontWeight: '800' },
  dealPrices: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: space.sm },
  originalPrice: { color: colors.muted, textDecorationLine: 'line-through' },
  dealNotice: { backgroundColor: colors.imageFallback, borderRadius: radius.md, padding: space.md },
  duration: { borderStartColor: colors.sheetDivider, borderStartWidth: 1, paddingStart: space.md, flexDirection: 'row', gap: space.xs, alignItems: 'center' },
})
