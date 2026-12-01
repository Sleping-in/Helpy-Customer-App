import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { getAppLanguage } from '../lib/app-language'
import { hasUserSession } from '../lib/session'
import { colors } from '../lib/theme'

const launchMark = require('../../assets/helpy/launcher/mark.png')

export default function SplashScreen() {
  useEffect(() => {
    let active = true
    const bootstrap = async () => {
      const [signedIn] = await Promise.all([hasUserSession().catch(() => false), getAppLanguage()])
      if (active) router.replace(signedIn ? '/home' : '/welcome')
    }
    void bootstrap()
    return () => { active = false }
  }, [])

  return (
    <View style={styles.container} accessible accessibilityLabel="Helpy">
      <StatusBar style="dark" />
      <Image accessible={false} source={launchMark} style={styles.brand} resizeMode="contain" />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  brand: { width: 152, height: 152 * 534 / 768 },
})
