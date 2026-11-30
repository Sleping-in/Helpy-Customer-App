import { useAppLanguage } from '../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { useEffect, useRef, useState } from 'react'
import {
  Keyboard, LayoutAnimation, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
} from 'react-native'
import type { HomeCategory } from '../lib/helpy-api'
import { colors, radius, space, touch } from '../lib/theme'
import { useReducedMotion } from './auth/useReducedMotion'
import { BookingSheet } from './booking/BookingSheet'
import { CategoryTile } from './CategoryTile'

export function CategoryBrowser({ categories, categoryId, onSelect, onMore, openFromLink, onCloseLink, refreshing, onRetry }: {
  categories: HomeCategory[]
  categoryId?: number
  onSelect: (id: number | undefined) => void
  onMore?: () => void
  openFromLink?: boolean
  onCloseLink?: () => void
  refreshing?: boolean
  onRetry?: () => void
}) {
  const { t, rtl } = useAppLanguage()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const scroll = useRef<ScrollView>(null)
  const reducedMotion = useReducedMotion()
  const { width, fontScale } = useWindowDimensions()
  const columns = width < 350 || fontScale >= 1.5 ? 3 : 4
  const tileWidth = Math.floor((width - 2 * space.xl - space.sm * (columns - 1)) / columns)
  const selected = categories.find(category => category.id === categoryId)
  const ordered = selected ? [selected, ...categories.filter(category => category.id !== categoryId)] : categories
  const term = query.trim().toLocaleLowerCase()
  const matches = ordered.filter(category => category.name.toLocaleLowerCase().includes(term))

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (rtl) scroll.current?.scrollToEnd({ animated: !reducedMotion })
      else scroll.current?.scrollTo({ x: 0, animated: !reducedMotion })
    })
    return () => cancelAnimationFrame(frame)
  }, [categories.length, categoryId, reducedMotion, rtl])

  function close() {
    Keyboard.dismiss()
    setOpen(false)
    setQuery('')
    if (openFromLink) onCloseLink?.()
  }

  function select(id: number) {
    if (!reducedMotion) {
      LayoutAnimation.configureNext({ duration: 220, update: { type: LayoutAnimation.Types.easeInEaseOut } })
    }
    onSelect(id === categoryId ? undefined : id)
    close()
  }

  return <View>
    <Text accessibilityRole="header" style={styles.heading}>{t('Categories')}</Text>
    {categories.length ? <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} removeClippedSubviews={false}
      keyboardShouldPersistTaps="handled" contentContainerStyle={styles.rail}>
      {ordered.map(category => <CategoryTile key={category.id} category={category}
        selected={category.id === categoryId} onPress={() => select(category.id)} />)}
      <Pressable accessibilityRole="button" accessibilityLabel={t('Browse all categories')}
        onPress={() => { Keyboard.dismiss(); if (onMore) onMore(); else setOpen(true) }}
        style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
        <View style={styles.moreArt}>
          <Ionicons name="ellipsis-horizontal" color={colors.blue} size={24} accessible={false} />
        </View>
        <Text style={styles.moreLabel}>{t('More')}</Text>
      </Pressable>
    </ScrollView> : refreshing ? <View accessibilityRole="progressbar" accessibilityLabel={t('Loading categories')} style={styles.rail}>
      {Array.from({ length: columns }, (_, index) => <View key={index} style={styles.skeleton} />)}
    </View> : onRetry ? <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
      <Text style={styles.link}>{t('Retry categories')}</Text>
    </Pressable> : null}

    <BookingSheet title={open || openFromLink ? t('All categories') : undefined} onClose={close}>
      <View style={styles.search}>
        <Ionicons name="search" size={19} color={colors.muted} accessible={false} />
        <TextInput accessibilityLabel={t('Search categories')} placeholder={t('Find a category')} value={query}
          onChangeText={setQuery} style={[styles.input, rtl && styles.rtlInput]} placeholderTextColor={colors.placeholder} />
      </View>
      <View style={styles.grid}>
        {matches.map(category => <CategoryTile key={category.id} grid width={tileWidth} category={category}
          selected={category.id === categoryId} onPress={() => select(category.id)} />)}
      </View>
      {term && !matches.length ? <Text style={styles.empty}>{t('No categories match your search.')}</Text> : null}
    </BookingSheet>
  </View>
}

const styles = StyleSheet.create({
  heading: { color: colors.ink, fontSize: 20, fontWeight: '800', letterSpacing: -0.3, marginVertical: space.sm },
  more: { width: 76, alignItems: 'center', gap: space.xs, minHeight: touch.min },
  moreArt: { width: 58, height: 54, marginVertical: 4, borderRadius: radius.md, backgroundColor: colors.imageFallback,
    alignItems: 'center', justifyContent: 'center' },
  moreLabel: { color: colors.blue, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  link: { color: colors.blue, fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.72 },
  rail: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingTop: space.xs, paddingBottom: space.sm },
  skeleton: { width: 76, height: 62, borderRadius: radius.md, backgroundColor: colors.skeleton },
  retry: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start' },
  search: { minHeight: touch.min, borderRadius: radius.pill, backgroundColor: colors.imageFallback,
    paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: { flex: 1, color: colors.ink, fontSize: 15, paddingVertical: space.sm },
  rtlInput: { textAlign: 'right' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg, columnGap: space.sm, paddingVertical: space.xs },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: space.lg },
})
