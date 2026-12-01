import { router } from 'expo-router'
import { hide } from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native'
import { getAppLanguage } from '../lib/app-language'
import { hasUserSession } from '../lib/session'
import { colors } from '../lib/theme'

const launchMark = require('../../assets/helpy/launcher/mark.png')

export default function SplashScreen() {
  const [artwork, setArtwork] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [progress] = useState(() => new Animated.Value(0))

  useEffect(() => {
    if (artwork === 'loading') return
    let active = true
    let animation: Animated.CompositeAnimation | undefined
    const session = Promise.all([hasUserSession().catch(() => false), getAppLanguage()])

    async function playMotion() {
      const reduceMotion = artwork !== 'ready' || await AccessibilityInfo.isReduceMotionEnabled().catch(() => true)
      if (!active) return

      hide()
      if (reduceMotion) return
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
      if (!active) return

      const useNativeDriver = Platform.OS !== 'web'
      animation = Animated.sequence([
        Animated.timing(progress, { toValue: 1, duration: 190, easing: Easing.out(Easing.cubic), useNativeDriver }),
        Animated.timing(progress, { toValue: 0, duration: 260, easing: Easing.inOut(Easing.cubic), useNativeDriver }),
      ])
      await new Promise<void>(resolve => animation?.start(() => resolve()))
    }

    void Promise.all([session, playMotion()]).then(([[signedIn]]) => {
      if (active) router.replace(signedIn ? '/home' : '/welcome')
    })
    return () => {
      active = false
      animation?.stop()
    }
  }, [artwork, progress])

  return (
    <View style={styles.container} accessible accessibilityLabel="Helpy">
      <StatusBar style="dark" />
      <Animated.View style={{ transform: [
        { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 12] }) },
        { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -7] }) },
        { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.09] }) },
      ] }}>
        <Image accessible={false} source={launchMark} style={styles.brand} resizeMode="contain"
          onLoad={() => setArtwork('ready')} onError={() => setArtwork('failed')} />
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  brand: { width: 152, height: 152 * 534 / 768 },
})
