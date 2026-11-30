import { useAppLanguage } from '../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { HomeCategory } from '../lib/helpy-api'
import { colors, radius, space, touch } from '../lib/theme'
import { CategoryArtwork } from './CategoryArtwork'

export function CategoryTile({ category, selected, onPress, width = 76, grid = false }: {
  category: HomeCategory
  selected: boolean
  onPress: () => void
  width?: number
  grid?: boolean
}) {
  const { t } = useAppLanguage()
  const fallback = <Ionicons name="grid-outline" size={24} color={colors.blue} accessible={false} />
  return <Pressable accessibilityRole="button" accessibilityLabel={category.name}
    accessibilityHint={selected ? t('Clears the category filter') : undefined}
    accessibilityState={{ selected }} onPress={onPress}
    style={({ pressed }) => [styles.shortcut, { width }, pressed && styles.pressed]}>
    <View style={[styles.art, grid && styles.gridArt, selected && styles.selected]}>
      <CategoryArtwork name={category.artworkName ?? category.name} image={category.image}
        style={[styles.image, { width: Math.min(62, Math.floor(width * 0.82)) }]} fallback={fallback} />
      {selected ? <View style={styles.check}>
        <Ionicons name="close" color={colors.white} size={12} accessible={false} />
      </View> : null}
    </View>
    <Text style={[styles.name, selected && styles.selectedName]}>{category.name}</Text>
  </Pressable>
}

const styles = StyleSheet.create({
  shortcut: { minHeight: touch.min, alignItems: 'center', gap: space.xs },
  art: { width: '100%', height: 62, borderRadius: radius.md, borderWidth: 1, borderColor: 'transparent',
    alignItems: 'center', justifyContent: 'center' },
  gridArt: { height: 68 },
  selected: { borderColor: colors.blue, backgroundColor: colors.categoryTint },
  check: { position: 'absolute', top: 3, end: 3, alignItems: 'center', justifyContent: 'center',
    width: 17, height: 17, borderRadius: 9, backgroundColor: colors.blue },
  image: { height: 54 },
  name: { color: colors.ink, fontSize: 12, lineHeight: 16, fontWeight: '600', textAlign: 'center' },
  selectedName: { color: colors.blue, fontWeight: '800' },
  pressed: { opacity: 0.72 },
})
