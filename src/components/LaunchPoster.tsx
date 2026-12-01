import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Animated, AppState, Easing, Image, Linking, Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAppLanguage } from '../lib/app-language'
import { launchPosterWebsite, loadUnseenLaunchPoster, rememberLaunchPoster, type LaunchPoster as Poster } from '../lib/launch-poster'
import { colors, radius, space, touch } from '../lib/theme'
import { useReducedMotion } from './auth/useReducedMotion'
import { SheetBackdrop } from './BottomSheet'

type PreparedPoster = Poster & { width: number; height: number }

function isForeground() {
  return AppState.currentState === 'active' || AppState.currentState === null
}

export function LaunchPoster() {
  const { language } = useAppLanguage()
  const [foreground, setForeground] = useState(isForeground)
  const [poster, setPoster] = useState<PreparedPoster>()

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      setForeground(state === 'active')
      if (state !== 'active') setPoster(undefined)
    })
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    if (!foreground) return
    const controller = new AbortController()
    const load = async () => {
      const candidate = await loadUnseenLaunchPoster(language, controller.signal)
      if (!candidate || controller.signal.aborted) return
      // Both native and React Native Web support the callback form.
      Image.getSize(candidate.image, (width, height) => {
        if (!controller.signal.aborted && isForeground() && width > 0 && height > 0) {
          setPoster({ ...candidate, width, height })
        }
      }, () => undefined)
    }
    void load().catch(() => undefined)
    return () => controller.abort()
  }, [foreground, language])

  return poster ? <PosterModal key={poster.version} poster={poster} /> : null
}

function PosterModal({ poster }: { poster: PreparedPoster }) {
  const { t } = useAppLanguage()
  const insets = useSafeAreaInsets()
  const window = useWindowDimensions()
  const reduceMotion = useReducedMotion()
  const [visible, setVisible] = useState(true)
  const [presented, setPresented] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [closing, setClosing] = useState(false)
  const [progress] = useState(() => new Animated.Value(0))
  const closeStarted = useRef(false)
  const destinationPending = useRef(false)
  const giveaway = poster.target_type === 'giveaway'
  const website = launchPosterWebsite(poster)
  const scale = Math.min(
    Math.max(1, Math.min(window.width - space.xxl * 2, 440)) / poster.width,
    Math.max(1, Math.min(window.height * 0.74, window.height - insets.top - insets.bottom - 76)) / poster.height,
  )

  const runDestination = useCallback(() => {
    if (!destinationPending.current) return
    destinationPending.current = false
    if (giveaway) router.push('/giveaway')
    else if (website) {
      void Linking.openURL(website).catch(() => Alert.alert(t('Couldn’t open this link')))
    }
  }, [giveaway, t, website])

  function close(openDestination = false) {
    if (closeStarted.current) return
    closeStarted.current = true
    destinationPending.current = openDestination
    setClosing(true)
  }

  useEffect(() => {
    if (!visible || !presented || (!loaded && !closing)) return
    if (!closing && isForeground()) void rememberLaunchPoster(poster.version).catch(() => undefined)
    const animation = Animated.timing(progress, {
      toValue: closing ? 0 : 1,
      duration: reduceMotion ? 0 : closing ? 180 : 320,
      easing: closing ? Easing.in(Easing.cubic) : Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    })
    animation.start(({ finished }) => {
      if (!finished || !closing) return
      setVisible(false)
      if (Platform.OS !== 'ios') requestAnimationFrame(runDestination)
    })
    return () => animation.stop()
  }, [closing, loaded, poster.version, presented, progress, reduceMotion, runDestination, visible])

  const canOpen = giveaway || Boolean(website)
  const artwork = <Image source={{ uri: poster.image }} resizeMode="contain"
    accessible={!canOpen} accessibilityLabel={canOpen ? undefined : poster.title}
    onLoad={() => setLoaded(true)} onError={() => close()}
    style={{ width: poster.width * scale, height: poster.height * scale }} />
  const closeLabel = t('Close poster')

  return <Modal visible={visible} transparent animationType="none" presentationStyle="overFullScreen"
    statusBarTranslucent navigationBarTranslucent onShow={() => setPresented(true)}
    onDismiss={runDestination} onRequestClose={() => close()}>
    <SheetBackdrop opacity={progress} />
    <Pressable accessible={false} onPress={() => close()} style={StyleSheet.absoluteFill} />
    <View pointerEvents="box-none" style={[styles.center, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Animated.View accessibilityViewIsModal onAccessibilityEscape={() => close()}
        accessibilityElementsHidden={!loaded || closing} importantForAccessibility={loaded && !closing ? 'auto' : 'no-hide-descendants'}
        pointerEvents={loaded && !closing ? 'auto' : 'none'}
        style={{
          opacity: progress,
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
            { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) },
          ],
        }}>
        <Pressable accessibilityRole="button" accessibilityLabel={closeLabel}
          onPress={() => close()} style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
          <Ionicons name="close" size={24} color={colors.ink} accessible={false} />
        </Pressable>
        {canOpen ? <Pressable accessibilityRole="link" accessibilityLabel={poster.title}
          accessibilityHint={t(giveaway ? 'Opens the giveaway leaderboard' : 'Opens a website')}
          onPress={() => close(true)} style={styles.artwork}>{artwork}</Pressable>
          : <View style={styles.artwork}>{artwork}</View>}
      </Animated.View>
    </View>
  </Modal>
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.xxl },
  close: {
    alignSelf: 'flex-end', alignItems: 'center', justifyContent: 'center', marginBottom: space.sm,
    width: touch.min, height: touch.min, borderRadius: touch.min / 2, backgroundColor: colors.white,
  },
  pressed: { opacity: 0.8 },
  artwork: { overflow: 'hidden', borderRadius: radius.xl },
})
