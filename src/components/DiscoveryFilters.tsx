import { useAppLanguage } from '../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { useState } from 'react'
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native'
import type { HomeBusiness } from '../lib/helpy-api'
import { colors, radius, space, touch } from '../lib/theme'
import { BookingSheet } from './booking/BookingSheet'
import { BookingButton } from './booking/BookingUI'

const budgets = [
  { id: 'any', label: 'Any price' },
  { id: 'under100', label: 'Under QAR 100' },
  { id: '100to250', label: 'QAR 100–250' },
  { id: 'over250', label: 'Over QAR 250' },
] as const
const sorts = [
  { id: 'default', label: 'Default' },
  { id: 'low', label: 'Price low to high' },
  { id: 'high', label: 'Price high to low' },
] as const

export type DiscoveryFilter = { budget: typeof budgets[number]['id']; sort: typeof sorts[number]['id'] }
export const defaultDiscoveryFilter: DiscoveryFilter = { budget: 'any', sort: 'default' }

export function priceMatches(price: number, budget: DiscoveryFilter['budget']) {
  switch (budget) {
    case 'under100': return price > 0 && price < 100
    case '100to250': return price >= 100 && price <= 250
    case 'over250': return price > 250
    default: return true
  }
}

export function orderByPrice<T>(items: T[], sort: DiscoveryFilter['sort'], priceOf: (item: T) => number) {
  if (sort === 'default') return items
  return [...items].sort((a, b) => {
    const first = priceOf(a)
    const second = priceOf(b)
    return Number(first <= 0) - Number(second <= 0) || (sort === 'low' ? first - second : second - first)
  })
}

export function filterProviders(businesses: HomeBusiness[], query: string, filter: DiscoveryFilter, categoryId?: number | null) {
  const term = query.trim().toLocaleLowerCase()
  const matches = businesses.flatMap(business => {
    const nameMatches = `${business.name} ${business.category}`.toLocaleLowerCase().includes(term)
    const offers = business.services.filter(service =>
      (!categoryId || service.categoryId === categoryId) && priceMatches(service.price, filter.budget)
      && (nameMatches || service.name.toLocaleLowerCase().includes(term)))
    if (!offers.length) return []
    const priced = offers.filter(offer => offer.price > 0).map(offer => offer.price)
    return [{ business, offers, cheapest: priced.length ? Math.min(...priced) : 0 }]
  })
  return orderByPrice(matches, filter.sort, item => item.cheapest)
}

export function DiscoveryFilters({ value, onApply, label, showLabel }: {
  value: DiscoveryFilter
  onApply: (filter: DiscoveryFilter) => void
  label: string
  showLabel?: boolean
}) {
  const { t } = useAppLanguage()
  const [visible, setVisible] = useState(false)
  const [draft, setDraft] = useState(value)
  const count = Number(value.budget !== 'any') + Number(value.sort !== 'default')

  function open() {
    Keyboard.dismiss()
    setDraft(value)
    setVisible(true)
  }

  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityValue={count > 0 ? { text: `${count} active` } : undefined}
      style={[styles.trigger, showLabel && styles.labeledTrigger, count > 0 && styles.active]} onPress={open}>
      <Ionicons name="options-outline" size={showLabel ? 17 : 22} color={count ? colors.blue : colors.ink} accessible={false} />
      {showLabel ? <Text style={[styles.chipLabel, count > 0 && styles.selectedLabel]}>{label}</Text> : null}
      {count > 0 ? <View style={styles.dot} /> : null}
    </Pressable>
    <BookingSheet title={visible ? t('Filters') : undefined} onClose={() => setVisible(false)}
      footer={<BookingButton label={t('Show results')} onPress={() => { onApply(draft); setVisible(false) }} />}>
      <View style={styles.field}>
        <Text accessibilityRole="header" style={styles.heading}>{t('Price')}</Text>
        <View style={styles.choices}>
          {budgets.map(({ id, label }) => <Choice key={id} label={label} selected={draft.budget === id}
            onPress={() => setDraft(current => ({ ...current, budget: id }))} />)}
        </View>
      </View>
      <View style={styles.field}>
        <Text accessibilityRole="header" style={styles.heading}>{t('Sort by')}</Text>
        <View style={styles.choices}>
          {sorts.map(({ id, label }) => <Choice key={id} label={label} selected={draft.sort === id}
            onPress={() => setDraft(current => ({ ...current, sort: id }))} />)}
        </View>
      </View>
      <Pressable accessibilityRole="button" style={styles.reset} onPress={() => setDraft(defaultDiscoveryFilter)}>
        <Text style={styles.resetLabel}>{t('Reset filters')}</Text>
      </Pressable>
    </BookingSheet>
  </>
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected }} onPress={onPress}
    style={[styles.chip, selected && styles.active]}>
    <Text style={[styles.chipLabel, selected && styles.selectedLabel]}>{label}</Text>
  </Pressable>
}

const styles = StyleSheet.create({
  trigger: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.imageFallback, borderWidth: 1, borderColor: 'transparent' },
  labeledTrigger: { width: undefined, height: undefined, minHeight: touch.min, flexDirection: 'row',
    paddingHorizontal: space.md, gap: space.xs, borderRadius: radius.pill },
  active: { backgroundColor: colors.categoryTint, borderColor: colors.blue },
  dot: { position: 'absolute', top: 8, end: 8, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.blue },
  field: { gap: space.sm },
  heading: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: touch.min, justifyContent: 'center', paddingHorizontal: space.md, paddingVertical: space.sm,
    backgroundColor: colors.imageFallback, borderRadius: radius.pill, borderWidth: 1, borderColor: 'transparent' },
  chipLabel: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  selectedLabel: { color: colors.blue },
  reset: { alignSelf: 'flex-start', minHeight: touch.min, justifyContent: 'center' },
  resetLabel: { color: colors.blue, fontWeight: '700' },
})
