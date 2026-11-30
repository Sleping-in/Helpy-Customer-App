import { Ionicons } from '@expo/vector-icons'
import { useEffect } from 'react'
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useAppLanguage } from '../../lib/app-language'
import type { AuthNotice } from './useAuthAction'

const errorInk = '#a12838'

export const invalidInput = { borderColor: '#bb5361', backgroundColor: '#fff7f8' }

function useErrorAnnouncement(message: string) {
  useEffect(() => {
    if (Platform.OS === 'ios' && message) AccessibilityInfo.announceForAccessibility(message)
  }, [message])
}

export function AuthFieldError({ message }: { message?: string }) {
  const { t } = useAppLanguage()
  useErrorAnnouncement(message ? t(message) : '')
  if (!message) return null
  return (
    <View style={styles.field}>
      <Ionicons accessible={false} name="alert-circle-outline" size={16} color={errorInk} />
      <Text accessibilityLiveRegion="polite" style={styles.fieldText}>{t(message)}</Text>
    </View>
  )
}

export function AuthErrorNotice({ notice, onResend, onRetry }: {
  notice: AuthNotice | null; onResend?: () => void; onRetry: () => void
}) {
  const { t } = useAppLanguage()
  useErrorAnnouncement(notice ? `${t(notice.title)}. ${t(notice.message)}` : '')
  if (!notice) return null
  if (notice.kind === 'connection') {
    return (
      <View style={styles.connection}>
        <View style={styles.connectionIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Ionicons name="cloud-offline-outline" size={20} color="#0054db" />
        </View>
        <View style={styles.connectionBody} accessibilityLiveRegion="polite">
          <Text style={styles.title}>{t(notice.title)}</Text>
          <Text style={styles.connectionMessage}>{t(notice.message)}</Text>
        </View>
      </View>
    )
  }
  const action = notice.action === 'resend' ? onResend : notice.action === 'retry' ? onRetry : undefined
  return (
    <View style={styles.notice}>
      <Ionicons accessible={false} name="information-circle-outline" size={22} color="#0054db" />
      <View style={styles.noticeBody}>
        <View accessibilityLiveRegion="polite">
          <Text style={styles.title}>{t(notice.title)}</Text>
          <Text style={styles.message}>{t(notice.message)}</Text>
        </View>
        {action && (
          <Pressable accessibilityRole="button" onPress={action} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <Text style={styles.actionText}>{t(notice.action === 'resend' ? 'Resend code' : 'Try again')}</Text>
          </Pressable>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  fieldText: { color: errorInk, flex: 1, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  connection: { alignSelf: 'center', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 10 },
  connectionIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#eaf2ff', alignItems: 'center', justifyContent: 'center' },
  connectionBody: { flexShrink: 1 },
  connectionMessage: { color: '#465775', fontSize: 13, lineHeight: 18, marginTop: 2 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 16, borderWidth: 1, borderColor: '#d8e5fb', backgroundColor: '#f2f6ff', padding: 14 },
  noticeBody: { flex: 1 },
  title: { color: '#172747', fontSize: 15, fontWeight: '700' },
  message: { color: '#465775', fontSize: 14, lineHeight: 20, marginTop: 3 },
  action: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', marginBottom: -6 },
  actionText: { color: '#0054db', fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.6 },
})
