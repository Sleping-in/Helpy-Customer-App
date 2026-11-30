import { useRef, useState } from 'react'
import { getFavoriteServices, setServiceFavorite, type HomeService } from './helpy-api'
import { hasUserSession, readAccessToken } from './session'
import { useAccountData } from './use-account-data'

async function loadFavoriteServices(signal: AbortSignal) {
  const accessToken = await readAccessToken()
  if (!accessToken || !await hasUserSession()) return { accessToken: undefined, services: [] }
  const services = await getFavoriteServices(accessToken, signal)
  if (accessToken !== await readAccessToken()) return { accessToken: undefined, services: [] }
  return { accessToken, services }
}

export function useFavoriteServices() {
  const resource = useAccountData(loadFavoriteServices)
  const changing = useRef(false)
  const [savingId, setSavingId] = useState<number>()

  async function change(service: HomeService, saved: boolean) {
    const token = resource.data?.accessToken
    if (changing.current || !token) return
    changing.current = true
    setSavingId(service.serviceVendorMapId)
    try {
      if (token !== await readAccessToken()) return
      const services = await setServiceFavorite(token, service, saved)
      if (token === await readAccessToken()) resource.setData({ accessToken: token, services })
    } finally {
      changing.current = false
      setSavingId(undefined)
    }
  }

  return { ...resource, savingId, change }
}
