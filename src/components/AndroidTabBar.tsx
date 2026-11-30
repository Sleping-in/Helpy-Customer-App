import { Ionicons } from '@expo/vector-icons'
import type { BottomTabBarProps } from 'expo-router/js-tabs'
import { useEffect, useState } from 'react'
import { Animated, Easing, Keyboard, Pressable, StyleSheet, Text, View, useAnimatedValue } from 'react-native'
import { useAppLanguage } from '../lib/app-language'
import { cardShadow, colors, space } from '../lib/theme'
import { useReducedMotion } from './auth/useReducedMotion'

const icons = {
  index: ['home-outline', 'home'],
  services: ['grid-outline', 'grid'],
  bookings: ['calendar-outline', 'calendar'],
  profile: ['person-outline', 'person'],
} as const

const inset = 5

export function AndroidTabBar({ state, descriptors, navigation, insets, onHeightChange }: BottomTabBarProps & {
  onHeightChange: (height: number) => void
}) {
  const { direction, rtl } = useAppLanguage()
  const reducedMotion = useReducedMotion()
  const selected = useAnimatedValue(state.index)
  const [width, setWidth] = useState(0)
  const [keyboardOpen, setKeyboardOpen] = useState(() => Keyboard.isVisible())
  const tabWidth = Math.max(0, width - 2 * inset) / state.routes.length

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => { setKeyboardOpen(true); onHeightChange(0) })
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false))
    return () => { show.remove(); hide.remove() }
  }, [onHeightChange])

  useEffect(() => {
    if (reducedMotion) {
      selected.setValue(state.index)
      return
    }
    const motion = Animated.timing(selected, {
      toValue: state.index, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    })
    motion.start()
    return () => motion.stop()
  }, [reducedMotion, selected, state.index])

  if (keyboardOpen) return null

  return <View style={[styles.frame, { paddingBottom: insets.bottom + space.sm }]}
    onLayout={event => onHeightChange(event.nativeEvent.layout.height)}>
    <View style={[styles.bar, { direction }]} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {tabWidth > 0 ? <Animated.View pointerEvents="none" style={[styles.indicator, {
        width: tabWidth,
        transform: [{ translateX: Animated.multiply(selected, rtl ? -tabWidth : tabWidth) }],
      }]} /> : null}
      {state.routes.map((route, index) => {
        const focused = state.index === index
        const { title } = descriptors[route.key].options
        const icon = icons[route.name as keyof typeof icons]?.[focused ? 1 : 0]
        return <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel={title}
          accessibilityState={{ selected: focused }}
          onPress={() => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params)
          }}
          onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
          style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
          {icon ? <Ionicons name={icon} size={21} color={focused ? colors.blue : colors.muted} accessible={false} /> : null}
          <Text numberOfLines={1} style={[styles.label, focused && styles.activeLabel]}>{title}</Text>
        </Pressable>
      })}
    </View>
  </View>
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: colors.background, paddingHorizontal: space.lg, paddingTop: space.sm,
  },
  bar: {
    ...cardShadow, backgroundColor: colors.white, borderColor: colors.cardBorder, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 34, flexDirection: 'row', padding: inset,
  },
  indicator: {
    position: 'absolute', start: inset, top: inset, bottom: inset, borderRadius: 28,
    backgroundColor: colors.categoryTint,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48, paddingVertical: space.xs, gap: 2 },
  pressed: { opacity: 0.68 },
  label: { color: colors.muted, fontSize: 11, fontWeight: '600', maxWidth: '100%' },
  activeLabel: { color: colors.blue, fontWeight: '700' },
})
