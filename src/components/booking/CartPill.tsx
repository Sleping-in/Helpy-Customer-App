import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAppLanguage } from '../../lib/app-language'
import { bookingNumber, money, useCheckoutLines } from '../../lib/booking'
import { colors, radius, space } from '../../lib/theme'
import { useReducedMotion } from '../auth/useReducedMotion'

export const nativeCartDock = Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26

export function CartPill({ vendorId, browse = false, dock = false, insetBottom = false, active = true }: {
  vendorId: number; browse?: boolean; dock?: boolean; insetBottom?: boolean; active?: boolean
}) {
  const { t, direction, rtl } = useAppLanguage()
  const lines = useCheckoutLines(vendorId)
  const count = lines.reduce((sum, line) => sum + line.quantity, 0)
  const estimate = lines.reduce((sum, { service, quantity, deal }) => sum + Math.round((deal?.price ?? service.price) * 100) * quantity, 0) / 100
  const subtotal = lines.some(line => line.deal?.variesByBranch) ? t('From {price}', { price: money(estimate) }) : money(estimate)
  const { bottom } = useSafeAreaInsets()
  const reducedMotion = useReducedMotion()
  const show = count > 0
  const [phase] = useState(() => new Animated.Value(0))
  const revealed = useRef(false)
  const wasActive = useRef(active)

  useEffect(() => {
    const returning = active && !wasActive.current
    wasActive.current = active
    if (!show) {
      revealed.current = false
      phase.setValue(0)
      return
    }
    if (!active || revealed.current) return
    if (reducedMotion) {
      revealed.current = true
      phase.setValue(1)
      return
    }
    // A newly selected service can update the cart before its detail sheet has closed.
    const animation = Animated.timing(phase, {
      toValue: 1, delay: returning ? 250 : 0, duration: 260,
      easing: Easing.out(Easing.cubic), useNativeDriver: true,
    })
    animation.start(({ finished }) => { if (finished) revealed.current = true })
    return () => animation.stop()
  }, [active, phase, reducedMotion, show])

  if (!show) return null
  return <View style={[
    styles.wrap, dock && styles.dock, { direction }, insetBottom && { paddingBottom: Math.max(bottom, space.sm) },
  ]}>
    <Animated.View style={{
      transform: [{ translateY: phase.interpolate({ inputRange: [0, 1], outputRange: [dock ? 54 : 96, 0] }) }],
    }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('View checkout, {count} {services}', {
        count: bookingNumber(count), services: t(count === 1 ? 'service' : 'services'),
      })}
        accessibilityValue={{ text: subtotal }}
        style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
        onPress={() => {
          const checkout = { pathname: '/booking-review' as const, params: { vendorId: String(vendorId) } }
          if (browse) router.dismissTo(checkout)
          else router.push(checkout)
        }}>
        <View style={styles.count}><Text style={styles.countText}>{bookingNumber(count)}</Text></View>
        <Text numberOfLines={1} style={styles.provider}>{lines[0].service.provider}</Text>
        <Text numberOfLines={1} style={styles.subtotal}>{subtotal}</Text>
        <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} color={colors.white} size={18} />
      </Pressable>
    </Animated.View>
  </View>
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden', backgroundColor: colors.white, paddingHorizontal: space.lg, paddingVertical: space.sm },
  dock: { flex: 1, justifyContent: 'center', backgroundColor: 'transparent', paddingHorizontal: 0, paddingVertical: 0 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.circle, paddingHorizontal: space.md, minHeight: 50, backgroundColor: colors.blue },
  count: { borderRadius: radius.circle, minWidth: 27, height: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, paddingHorizontal: space.xs },
  countText: { color: colors.blue, fontWeight: '800', fontVariant: ['tabular-nums'] },
  provider: { color: colors.white, fontWeight: '800', fontSize: 15, flex: 1 },
  subtotal: { color: colors.white, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.75 },
})
