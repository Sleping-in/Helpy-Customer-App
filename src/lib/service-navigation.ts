import { router } from 'expo-router'
import type { HomeService } from './helpy-api'

export function openFeaturedService(service: HomeService) {
  router.push({
    pathname: '/business-detail',
    params: { vendorId: String(service.vendorId), featuredServiceId: String(service.serviceVendorMapId) },
  })
}
