import { useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { useAppLanguage, type AppLanguage } from './app-language'

export function useAccountData<T>(fetchData: (signal: AbortSignal, language: AppLanguage) => Promise<T>) {
  const { language } = useAppLanguage()
  const active = useRef<AbortController | undefined>(undefined)
  const loaded = useRef(false)
  const [data, setData] = useState<T>()
  const [error, setError] = useState<unknown>()
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async (refresh = false) => {
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    setError(undefined)
    setLoading(!refresh && !loaded.current)
    setRefreshing(refresh)
    try {
      const response = await fetchData(controller.signal, language)
      if (!controller.signal.aborted) {
        loaded.current = true
        setData(response)
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason)
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [fetchData, language])

  useFocusEffect(useCallback(() => {
    void load()
    return () => { active.current?.abort() }
  }, [load]))

  return { data, setData, error, loading, refreshing, load }
}
