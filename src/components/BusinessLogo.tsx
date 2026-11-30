import { useState } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { colors, radius } from '../lib/theme'

export function BusinessLogo({ name, uri, photo, size = 64 }: { name: string; uri: string; photo?: string; size?: number }) {
  const [failed, setFailed] = useState<string[]>([])
  const source = [uri, photo].find(candidate => candidate && !failed.includes(candidate))
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0] ?? '').join('').toUpperCase()
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.logo, {
    width: size,
    height: size,
    borderRadius: Math.min(radius.lg, Math.round(size / 3.6)),
  }]}>
    {source ? <Image key={source}
      source={{ uri: source }}
      resizeMode={source === uri ? 'contain' : 'cover'}
      style={styles.image}
      accessible={false}
      onError={() => setFailed(previous => previous.includes(source) ? previous : [...previous, source])}
    /> : <Text style={[styles.initials, { fontSize: Math.round(size * 0.31) }]}>{initials}</Text>}
  </View>
}

const styles = StyleSheet.create({
  logo: { backgroundColor: colors.imageFallback, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  initials: { color: colors.blue, fontWeight: '800' },
})
