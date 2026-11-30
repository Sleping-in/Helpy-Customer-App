import { Ionicons } from '@expo/vector-icons'
import { useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { useAppLanguage } from '../lib/app-language'
import { syncPushRegistration, type PushStatus } from '../lib/firebase-push'
import { colors, radius, space, touch } from '../lib/theme'

export function PushNotificationSettings() {
  const { t } = useAppLanguage()
  const [status, setStatus] = useState<PushStatus | 'failed'>('unavailable')
  const [busy, setBusy] = useState(false)
  const [prompted, setPrompted] = useState(false)
  const revision = useRef(0)
  const prompting = useRef(false)

  const refresh = useCallback(async (prompt = false) => {
    if (prompting.current) return
    const id = ++revision.current
    if (prompt) {
      prompting.current = true
      setBusy(true)
    }
    try {
      const next = await syncPushRegistration(prompt)
      if (id === revision.current) setStatus(next)
    } catch {
      if (id === revision.current) setStatus('failed')
    } finally {
      if (prompt) {
        prompting.current = false
        setBusy(false)
      }
      if (id === revision.current) {
        if (prompt) setPrompted(true)
      }
    }
  }, [])

  useFocusEffect(useCallback(() => {
    void refresh()
    const resume = AppState.addEventListener('change', state => { if (state === 'active') void refresh() })
    return () => { revision.current += 1; resume.remove() }
  }, [refresh]))

  if (status === 'unavailable' || status === 'sign-in') return null
  const showSettings = status === 'enabled' || (status === 'permission' && prompted)
  const action = showSettings ? 'Settings' : status === 'failed' ? 'Try again' : 'Enable'
  return <View style={styles.card}>
    <Ionicons name="phone-portrait-outline" size={22} color={colors.blue} accessible={false} />
    <View style={styles.text}>
      <Text style={styles.title}>{t('Push notifications')}</Text>
      <Text style={styles.note}>{t(status === 'enabled' ? 'Enabled on this device'
        : status === 'failed' ? 'Couldn’t register this device' : 'Get appointment updates on this device')}</Text>
    </View>
    <Pressable accessibilityRole="button" disabled={busy} style={styles.action}
      onPress={() => showSettings ? void Linking.openSettings().catch(() => undefined) : void refresh(true)}>
      <Text style={styles.actionLabel}>{t(busy ? 'Enabling…' : action)}</Text>
    </Pressable>
  </View>
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md, backgroundColor: colors.white,
    borderRadius: radius.lg, padding: space.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider },
  text: { flex: 1, minWidth: 118, gap: space.xs },
  title: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  note: { color: colors.muted, fontSize: 13 },
  action: { minHeight: touch.min, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.imageFallback },
  actionLabel: { color: colors.ink, fontSize: 14, fontWeight: '700' },
})
