import { useAppLanguage } from '../lib/app-language'
import { useCallback, useEffect, useRef } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { colors, space, touch } from '../lib/theme'

type Category = { id: number; name: string }

export function StorefrontCategoryRail({ sections, selected, onJump, reduceMotion, pinned = false, hidden = false }: {
  sections: Category[]
  selected?: number
  onJump: (id: number) => void
  reduceMotion: boolean
  pinned?: boolean
  hidden?: boolean
}) {
  const { t } = useAppLanguage()
  const rail = useRef<ScrollView>(null)
  const sizes = useRef<Record<number, { x: number; width: number }>>({})
  const viewport = useRef(0)
  const offset = useRef(0)

  const revealSelected = useCallback(() => {
    const item = selected === undefined ? undefined : sizes.current[selected]
    if (!item || !viewport.current || hidden) return
    const x = offset.current
    if (item.x < x || item.x + item.width > x + viewport.current) {
      rail.current?.scrollTo({ x: Math.max(0, item.x - space.xs), animated: !reduceMotion })
    }
  }, [hidden, reduceMotion, selected])

  useEffect(revealSelected, [revealSelected])

  return <View style={[styles.outer, pinned && styles.pinned, hidden && styles.hidden]}
    pointerEvents={hidden ? 'none' : 'auto'} accessibilityElementsHidden={hidden}
    importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}>
    <ScrollView horizontal ref={rail} accessibilityLabel={t('Service categories')} showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.items} keyboardShouldPersistTaps="handled" scrollEventThrottle={32}
      onLayout={event => { viewport.current = event.nativeEvent.layout.width; revealSelected() }}
      onScroll={event => { offset.current = event.nativeEvent.contentOffset.x }}>
      {sections.map(section => {
        const active = section.id === selected
        return <Pressable key={section.id} accessibilityRole="button" accessibilityLabel={t('Jump to {section}', { section: section.name })}
          accessibilityState={{ selected: active }} onPress={() => onJump(section.id)}
          onLayout={event => {
            sizes.current[section.id] = event.nativeEvent.layout
            if (active) revealSelected()
          }}
          style={[styles.shortcut, active && styles.active]}>
          <Text style={[styles.label, active && styles.activeLabel]}>{section.name}</Text>
        </Pressable>
      })}
    </ScrollView>
  </View>
}

const styles = StyleSheet.create({
  outer: { marginHorizontal: space.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider },
  pinned: { flex: 1, marginHorizontal: 0, borderBottomWidth: 0 },
  hidden: { opacity: 0 },
  items: { gap: space.xl, paddingHorizontal: space.xs },
  shortcut: { justifyContent: 'center', minHeight: touch.min, borderBottomWidth: 3, borderColor: 'transparent' },
  active: { borderColor: colors.blue },
  label: { color: colors.muted, fontSize: 15, fontWeight: '700' },
  activeLabel: { color: colors.ink },
})
