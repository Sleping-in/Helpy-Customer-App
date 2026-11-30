import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { getAppLanguage } from '../lib/app-language'
import { hasUserSession } from '../lib/session'
import { colors } from '../lib/theme'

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
      <StatusBar style="light" />
      <Image accessible={false} source={require('../../assets/helpy/splash-mark.png')} style={styles.brand} resizeMode="contain" />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  brand: { width: 112, height: 61 },
})
