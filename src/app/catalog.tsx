import { Redirect, useLocalSearchParams } from 'expo-router'

export default function CatalogRedirect() {
  const { view, categoryId } = useLocalSearchParams<{ view?: string; categoryId?: string }>()
  return <Redirect href={{
    pathname: '/(tabs)/services',
    params: { categoryId: categoryId ?? 'all', picker: view === 'categories' ? 'categories' : undefined },
  }} />
}
