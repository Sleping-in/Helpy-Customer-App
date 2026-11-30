import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

const DiscoveryCategory = createContext<{
  categoryId: number | undefined
  selectCategory: (id: number | undefined) => void
} | null>(null)

export function DiscoveryCategoryProvider({ children }: { children: ReactNode }) {
  const [categoryId, selectCategory] = useState<number>()
  const value = useMemo(() => ({ categoryId, selectCategory }), [categoryId])
  return <DiscoveryCategory.Provider value={value}>{children}</DiscoveryCategory.Provider>
}

export function useDiscoveryCategory() {
  const value = useContext(DiscoveryCategory)
  if (!value) throw new Error('Discovery category selection requires the tab layout.')
  return value
}
