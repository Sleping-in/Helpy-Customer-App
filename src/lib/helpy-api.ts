import { cachedResource, invalidateApiCache } from './api-cache'
import { getOrCreateDeviceId, readAccessToken, readSessionUserId } from './session'
import { appText, currentAppLanguage, getAppLanguage, type AppLanguage } from './app-language'

const DEFAULT_API_BASE = 'https://admin.helpyapp.tech/api/v1'
const API_BASE = (process.env.EXPO_PUBLIC_HELPY_API_BASE || DEFAULT_API_BASE).replace(/\/$/, '')
/** Required by store-address; the backend scopes this customer app to Qatar. */
export const QATAR_COUNTRY_ID = 179

type Envelope<T> = { status?: boolean; message?: string; data?: T }
type ServicePage = { data?: Record<string, unknown>[]; limit?: number }

export type ServiceCatalogSort = 'recently_added' | 'price_low_high' | 'price_high_low'

export type HomeBanner = {
  id: string
  name: string
  image: string
  serviceId: number
  targetId: number
  targetType: string
  redirectUrl: string
}

export type HomeCategory = { id: number; name: string; artworkName?: string; image: string; count: number }

export type HomeService = {
  id: string
  serviceVendorMapId: number
  serviceId: number
  vendorId: number
  categoryId: number
  bookingTypeId?: 1 | 2 | 3
  name: string
  provider: string
  category: string
  price: number
  rating: number
  reviews: number
  image: string
  description: string
  raw: Record<string, unknown>
}

export type HomeBusiness = {
  id: number
  name: string
  image: string
  coverImage: string
  rating: number
  category: string
  services: HomeService[]
  raw: Record<string, unknown>
}

export type DealQuote = { promoCodeId: number; originalPrice: number; price: number }
export type HomeDeal = DealQuote & {
  service: HomeService
  variesByBranch: boolean
  branchId?: number
}

export type BusinessService = HomeService & { photos: string[] }
export type BusinessServiceGroup = { id: number; name: string; services: BusinessService[] }
export type BusinessDetails = Omit<HomeBusiness, 'services' | 'coverImage' | 'raw'> & { about: string; groups: BusinessServiceGroup[] }

export type HomeAddress = {
  id: string
  title: string
  address: string
  isDefault: boolean
  raw: Record<string, unknown>
}

export type HelpyState = { id: number; name: string; nameAr: string }

export type HelpyCity = {
  id: number
  name: string
  nameAr: string
  stateId: number
  latitude?: number
  longitude?: number
}

export type HelpyAddressInput = {
  addressType: 1 | 2 | 3
  title: string
  address: string
  stateId: number
  cityId: number
  countryId?: number
  buildingNumber: string
  zone?: string
  street?: string
  floor?: string
  apartment?: string
  landmark?: string
  latitude?: number
  longitude?: number
  notes?: string
  isDefault?: boolean
}

export type HelpyProfile = {
  id: number
  name: string
  nameAr: string
  email: string
  phone: string
  about: string
  image: string
  walletBalance: number
  raw: Record<string, unknown>
}

export type FileUpload = { uri: string; name: string; file: Blob }
export type PhotoUpload = FileUpload

export type WalletTransaction = {
  id: string
  type: 'credit' | 'debit'
  amount: number
  description: string
  date: string
}

export type CustomerPolicy = { key: 'terms' | 'privacy' | 'cancellation' | 'faq'; url: string }

export type BookingService = {
  name: string
  image?: string
  serviceVendorMapId: number
  quantity?: number
  price?: number
}

export type HelpyBooking = {
  id: string
  reference: string
  service: string
  provider: string
  providerId: number
  services: BookingService[]
  date: string
  time: string
  appointmentStart?: string
  appointmentEnd?: string
  branchName?: string
  status: string
  price: number
  image: string
  address: string
  reviewed: boolean
  customerActions?: { cancel: boolean; reschedule: boolean }
  raw: Record<string, unknown>
}

export type HelpyNotification = {
  id: string
  title: string
  message: string
  createdAt: string
  unread: boolean
  bookingId?: string
  raw: Record<string, unknown>
}

const DOHA = { latitude: 25.2854, longitude: 51.5310 }
let requestLocation = DOHA
const cityCache = new Map<number, HelpyCity[]>()

async function cacheUser() {
  return await readSessionUserId() ?? 'session'
}

// Sent as the `lan`/`long` headers. The backend uses them to compute each service's `distance`.
export function setRequestLocation(point?: { latitude: number; longitude: number }) {
  requestLocation = point || DOHA
}

export function addressCoordinates(address?: HomeAddress) {
  if (!address) return undefined
  const read = (raw: Record<string, unknown>) => {
    const pick = (keys: string[]) => keys.map(key => raw[key]).find(item => item !== null && item !== undefined && item !== '')
    const latitude = Number(pick(['latitude', 'latitute', 'lat']))
    const longitude = Number(pick(['longitude', 'longtitude', 'lng', 'lon']))
    const valid = Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && !(latitude === 0 && longitude === 0)
    return valid ? { latitude, longitude } : undefined
  }
  const nested = address.raw.location && typeof address.raw.location === 'object' ? address.raw.location as Record<string, unknown> : undefined
  return read(address.raw) || (nested ? read(nested) : undefined)
}

const value = (record: Record<string, unknown>, ...keys: string[]) => keys.map(key => record[key]).find(item => item !== null && item !== undefined && item !== '')
const stringValue = (item: unknown, fallback = '') => item === null || item === undefined ? fallback : String(item)
const numberValue = (item: unknown, fallback = 0) => Number.isFinite(Number(item)) ? Number(item) : fallback
const clean = (item: unknown) => stringValue(item).replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

function localized(row: Record<string, unknown>, field: string, language: AppLanguage) {
  const english = [`${field}_english`, `${field}_en`]
  const fields = language === 'ar' ? [`${field}_ar`, field, ...english] : [...english, field]
  return fields.map(key => typeof row[key] === 'string' ? String(row[key]).trim() : '').find(Boolean) ?? ''
}

function imageFrom(item: unknown) {
  if (typeof item === 'string') return /^https?:\/\//i.test(item) ? item : ''
  if (item && typeof item === 'object') return imageFrom(value(item as Record<string, unknown>, 'url', 'image_url', 'image', 'path'))
  return ''
}

function imageFromList(item: unknown) {
  if (Array.isArray(item)) return imageFrom(item.find(entry => Boolean(imageFrom(entry))))
  return imageFrom(item)
}

function providerImage(item: Record<string, unknown>) {
  const candidates = ['vendor_profile_image_url', 'user_profile_image_url', 'image_url', 'image', 'profile_photo']
    .map(key => imageFrom(item[key]))
  const realImage = candidates.find(candidate => candidate && !/\/(?:default-image|deafult_user|default_user)\./i.test(candidate))
  if (realImage) return realImage
  const filename = stringValue(item.profile_photo)
  if (/^[a-z0-9_-]+\.(?:png|jpe?g|webp)$/i.test(filename)) return `https://helpy-users-image.s3.me-central-1.amazonaws.com/user/main/${filename}`
  return ''
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'DELETE'
  signal?: AbortSignal
  accessToken?: string
  public?: boolean
  language?: AppLanguage
  query?: Record<string, string | number>
  form?: Record<string, string | number>
  json?: Record<string, unknown>
  multipart?: Record<string, string | number | FileUpload | undefined | null>
}

function formatApiError(payload: Envelope<unknown> | null, status: number) {
  const message = payload?.message || `Unable to load Helpy data (${status}).`
  const errors = payload && typeof payload === 'object' && 'errors' in payload
    ? (payload as { errors?: unknown }).errors
    : undefined
  if (errors && typeof errors === 'object' && errors !== null) {
    const details = Object.values(errors as Record<string, unknown>)
      .flatMap(value => Array.isArray(value) ? value : [value])
      .map(item => String(item || '').trim())
      .filter(Boolean)
    if (details.length) return `${message} ${details.join(' ')}`.trim()
  }
  return message
}

export class HelpyApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

export function helpyApiUrl(path: string) {
  return `${API_BASE}/${path}`
}

export async function request<T>(path: string, options: RequestOptions = {}) {
  const token = options.public ? undefined : options.accessToken ?? await readAccessToken()
  if (!token && !options.public) throw new HelpyApiError('Your session has expired. Please sign in again.', 401)
  const query = options.query ? `?${new URLSearchParams(Object.entries(options.query).map(([key, item]) => [key, String(item)])).toString()}` : ''
  const headers: Record<string, string> = {
    Accept: 'application/json',
    language: options.language ?? await getAppLanguage(),
    lan: String(requestLocation.latitude),
    long: String(requestLocation.longitude),
  }
  if (token) headers.Authorization = `Bearer ${token}`
  let body: string | FormData | undefined
  if (options.multipart) {
    const multipartBody = new FormData()
    Object.entries(options.multipart).forEach(([key, item]) => {
      if (item == null) return
      if (typeof item === 'object') multipartBody.append(key, item.file, item.name)
      else multipartBody.append(key, String(item))
    })
    body = multipartBody
  } else if (options.form) {
    body = new URLSearchParams(Object.entries(options.form).map(([key, item]) => [key, String(item)])).toString()
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
  } else if (options.json) {
    body = JSON.stringify(options.json)
    headers['Content-Type'] = 'application/json'
  }
  const controller = new AbortController()
  let timedOut = false
  const stop = () => controller.abort()
  if (options.signal?.aborted) controller.abort()
  options.signal?.addEventListener('abort', stop, { once: true })
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, 15_000)
  try {
    const response = await fetch(helpyApiUrl(path) + query, {
      method: options.method || (body ? 'POST' : 'GET'),
      headers,
      body,
      signal: controller.signal,
    }).catch(reason => {
      if (options.signal?.aborted) throw reason
      if (timedOut) throw new HelpyApiError('The request took too long. Try again.', 0)
      throw new HelpyApiError('Check your connection and try again.', 0)
    })
    const payload = await response.json().catch(() => null) as Envelope<T> | null
    if (!response.ok || !payload?.status) throw new HelpyApiError(formatApiError(payload, response.status), response.status)
    return payload.data as T
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', stop)
  }
}

async function catalogRequest<T>(path: string, options: Pick<RequestOptions, 'method' | 'query' | 'form' | 'language'> = {}) {
  return request<T>(path, options)
}

export function mapBanner(item: Record<string, unknown>, language = currentAppLanguage()): HomeBanner {
  const id = stringValue(value(item, 'banner_id', 'id'))
  const index = numberValue(item.banner_index)
  return {
    id: index > 0 ? `${id}:${index}` : id,
    name: localized(item, 'name', language) || localized(item, 'title', language) || appText(language, 'Featured service'),
    image: (language === 'ar' ? imageFromList(item.banner_images_ar) : '') || imageFromList(value(item, 'banner_images', 'image_url', 'image')),
    serviceId: numberValue(value(item, 'service_id')),
    targetId: numberValue(value(item, 'target_id')),
    targetType: stringValue(value(item, 'target_type')),
    redirectUrl: stringValue(value(item, 'redirect_url', 'url')),
  }
}

export function mapCategory(item: Record<string, unknown>, language = currentAppLanguage()): HomeCategory {
  return {
    id: numberValue(value(item, 'category_id', 'id')),
    name: localized(item, 'name', language) || appText(language, 'Category'),
    artworkName: localized(item, 'name', 'en') || undefined,
    image: imageFromList(value(item, 'category_image_url', 'category_image')),
    count: numberValue(value(item, 'service_count', 'services_count', 'total_services')),
  }
}

export async function loadCategories(signal?: AbortSignal, locale?: AppLanguage) {
  const language = locale ?? await getAppLanguage()
  if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' })
  return cachedResource(`categories:${language}`, 10 * 60_000, async () => {
    const fetchCategories = (language: AppLanguage) => request<Record<string, unknown>[]>('get-category-list', {
      language, query: { categoryImageSize: '64_64', provider_directory: 1 },
    })
    const rows = await fetchCategories(language)
    const categories = rows.map(item => mapCategory(item, language)).filter(category => category.id > 0)
    // Older API deployments localize name without including the English label used for bundled artwork.
    if (language !== 'ar' || !categories.some(category => /[\u0600-\u06ff]/.test(category.artworkName ?? ''))) return categories
    const english = await fetchCategories('en').catch(() => [])
    const names = new Map(english.map(row => [numberValue(value(row, 'category_id', 'id')), localized(row, 'name', 'en')]))
    return categories.map(category => ({ ...category, artworkName: names.get(category.id) || category.artworkName }))
  }, { persist: true, maxStaleMs: 24 * 60 * 60_000 })
}

export function mapService(item: Record<string, unknown>, categories: HomeCategory[] = [], language = currentAppLanguage()): HomeService {
  const rawCategory = item.category && typeof item.category === 'object' ? item.category as Record<string, unknown> : {}
  const bookingType = item.booking_type && typeof item.booking_type === 'object' ? item.booking_type as Record<string, unknown> : {}
  const bookingTypeId = Number(stringValue(value(item, 'booking_type_id') ?? bookingType.booking_type_id))
  const vendor = item.vendor && typeof item.vendor === 'object' ? item.vendor as Record<string, unknown> : {}
  const creator = item.created_by && typeof item.created_by === 'object' ? item.created_by as Record<string, unknown> : {}
  const nestedService = item.service && typeof item.service === 'object' ? item.service as Record<string, unknown> : {}
  const categoryId = numberValue(value(item, 'category_id', 'service_category_id'))
  const image = imageFrom(value(item, 'service_image_url', 'service_setup_image_url', 'image_url', 'image')) || imageFromList(item.all_service_images) || imageFrom(value(nestedService, 'service_image_url', 'image_url', 'image')) || imageFromList(item.all_service_images_small)
  const vendorId = numberValue(value(item, 'vendor_id', 'user_id', 'service_vendor_id') || value(creator, 'id') || value(vendor, 'id') || (typeof item.created_by === 'number' || typeof item.created_by === 'string' ? item.created_by : undefined))
  return {
    id: stringValue(value(item, 'service_vendor_mapp_id', 'id', 'service_id', 'name')),
    serviceVendorMapId: numberValue(value(item, 'service_vendor_mapp_id', 'id')),
    serviceId: numberValue(value(item, 'service_id')),
    vendorId,
    categoryId,
    bookingTypeId: bookingTypeId === 1 || bookingTypeId === 2 || bookingTypeId === 3 ? bookingTypeId : undefined,
    name: localized(item, 'name', language) || localized(item, 'service_name', language) || appText(language, 'Unnamed service'),
    provider: localized(creator, 'name', language) || localized(vendor, 'name', language)
      || localized(item, 'created_by_name', language) || localized(item, 'vendor_name', language)
      || localized(item, 'provider_name', language) || appText(language, 'Service provider'),
    category: localized(rawCategory, 'name', language) || categories.find(category => category.id === categoryId)?.name || appText(language, 'Services'),
    price: numberValue(value(item, 'price', 'service_price', 'amount')),
    rating: numberValue(value(item, 'rating', 'rateing', 'average_rating')),
    reviews: numberValue(value(item, 'review_count', 'reviews_count', 'total_reviews')),
    image,
    description: clean(localized(item, 'description', language) || localized(item, 'service_description', language)),
    raw: item,
  }
}

export function groupBusinesses(services: HomeService[], language = currentAppLanguage()) {
  const genericCategory = appText(language, 'Services')
  const grouped = new Map<number, HomeBusiness>()
  services.forEach(service => {
    if (!service.vendorId) return
    const creator = service.raw.created_by && typeof service.raw.created_by === 'object' ? service.raw.created_by as Record<string, unknown> : {}
    const serviceVendor = service.raw.vendor && typeof service.raw.vendor === 'object' ? service.raw.vendor as Record<string, unknown> : {}
    const image = providerImage(creator) || providerImage(serviceVendor)
    const coverImage = businessServicePhotos(service.raw)[0] || (usableCatalogImage(service.image) ? service.image : '')
    const current = grouped.get(service.vendorId)
    if (current) {
      current.services.push(service)
      if (!current.image && image) current.image = image
      if (!current.coverImage && coverImage) current.coverImage = coverImage
      if (current.category === genericCategory && service.category) current.category = service.category
      return
    }
    grouped.set(service.vendorId, {
      id: service.vendorId, name: service.provider, image, coverImage,
      rating: numberValue(value(creator, 'rateing', 'rating', 'average_rating'), service.rating),
      category: service.category, services: [service], raw: creator,
    })
  })
  return [...grouped.values()].filter(business => Boolean(business.name) && Boolean(business.id)).sort((a, b) => b.services.length - a.services.length || b.rating - a.rating || a.name.localeCompare(b.name) || a.id - b.id)
}

export function mapAddress(item: Record<string, unknown>, language = currentAppLanguage()): HomeAddress {
  const rawType = numberValue(item.address_type)
  const backendType = rawType === 1 ? 'Home' : rawType === 2 ? 'Work' : rawType === 3 ? 'Other' : ''
  const title = ['address_type_text', 'address_type_english', 'label', 'title', 'name']
    .map(key => stringValue(item[key]).trim())
    .find(candidate => candidate && !/^\d+$/.test(candidate)) || backendType || 'Saved address'
  return {
    id: stringValue(value(item, 'user_address_id', 'id', 'address_id'), 'address'),
    title: appText(language, language === 'ar' && title === 'Home' ? 'Home address' : title),
    address: localized(item, 'full_address', language) || localized(item, 'address', language) || stringValue(item.street_address),
    isDefault: ['1', 'true', 'yes'].includes(stringValue(value(item, 'is_default', 'default', 'isDefault')).trim().toLowerCase()),
    raw: item,
  }
}

type HomeData = {
  banners: HomeBanner[]
  categories: HomeCategory[]
  services: HomeService[]
  featuredServices: HomeService[]
  businesses: HomeBusiness[]
  homeProviders: HomeBusiness[]
  hasPopularProviders: boolean
  deals: HomeDeal[]
  addresses: HomeAddress[]
  hasUnreadNotifications: boolean
}
const HOME_PROVIDER_LIMIT = 12
let homePreview: { language: AppLanguage; businesses: HomeBusiness[] } | undefined

export function getCachedHomeBusiness(vendorId: number) {
  if (homePreview?.language !== currentAppLanguage()) return undefined
  return homePreview.businesses.find(business => business.id === vendorId)
}

async function fetchHomeData(language: AppLanguage): Promise<HomeData> {
  const [bannerRows, addresses, notifications, topProviders, dealRows, featuredRows, categories] = await Promise.all([
    catalogRequest<Record<string, unknown>[]>('get-banner-list', { language, query: { include_giveaway: 1 } }),
    loadAddresses().catch(() => []),
    getNotifications().catch(() => []),
    catalogRequest<Record<string, unknown>[]>('get-top-service-provider-list', {
      language, query: { limit: HOME_PROVIDER_LIMIT },
    }).catch(() => []),
    catalogRequest<Record<string, unknown>[]>('get-home-deals', { language, query: { serviceSetupImageSize: '375_240' } }).catch(() => []),
    catalogRequest<Record<string, unknown>[]>('get-featured-services-List', {
      language, query: { serviceSetupImageSize: '375_240', serviceImageSize: '375_240' },
    }).catch(() => []),
    loadCategories(undefined, language),
  ])
  const servicePages = await Promise.all(categories.map(category => {
      const params = { page: 1, category_id: category.id, service_id: 0, sort_by: 'recently_added', limit: 100 }
      return catalogRequest<ServicePage>('featured-services-List', { method: 'POST', query: params, form: params, language })
    }))
  const deduped = new Map<string, HomeService>()
  servicePages.flatMap(page => page.data || []).map(item => mapService(item, categories, language)).forEach(service => {
    if (service.id) deduped.set(service.id, service)
  })
  const services = [...deduped.values()]
  const featuredServices = mapServiceListings(featuredRows, categories, language)
  const businesses = groupBusinesses(services, language)
  const byId = new Map(businesses.map(business => [business.id, business]))
  const homeProvidersById = new Map<number, HomeBusiness>()
  let hasPopularProviders = false
  for (const row of Array.isArray(topProviders) ? topProviders : []) {
    const id = numberValue(row.id)
    if (!Number.isSafeInteger(id) || id <= 0 || homeProvidersById.has(id)) continue
    const existing = byId.get(id)
    const setup = row.service_setup && typeof row.service_setup === 'object' ? row.service_setup as Record<string, unknown> : {}
    const service = mapService({ ...setup, created_by: row }, categories, language)
    homeProvidersById.set(id, { id, name: localized(row, 'name', language) || existing?.name || appText(language, 'Service provider'), image: providerImage(row) || existing?.image || '',
      rating: numberValue(row.rateing, existing?.rating), category: existing?.category || service.category,
      coverImage: existing?.coverImage || businessServicePhotos(setup)[0] || (usableCatalogImage(service.image) ? service.image : ''),
      services: existing?.services ?? (service.serviceVendorMapId ? [service] : []), raw: row })
    hasPopularProviders ||= numberValue(row.weekly_bookings_count) > 0
    if (homeProvidersById.size === HOME_PROVIDER_LIMIT) break
  }
  for (const business of businesses) {
    if (homeProvidersById.size === HOME_PROVIDER_LIMIT) break
    if (!homeProvidersById.has(business.id)) homeProvidersById.set(business.id, business)
  }
  const homeProviders = [...homeProvidersById.values()]
  const deals = (Array.isArray(dealRows) ? dealRows : []).flatMap((row): HomeDeal[] => {
    if (!row.service || typeof row.service !== 'object') return []
    const service = mapService(row.service as Record<string, unknown>, categories, language)
    const quote = parseDealQuote(row, service.serviceVendorMapId)
    return quote && service.vendorId > 0 ? [{ ...quote, service, variesByBranch: row.varies_by_branch === true,
      branchId: numberValue(row.vendor_branch_id) || undefined }] : []
  })
  return { banners: bannerRows.map(item => mapBanner(item, language)).filter(item => Boolean(item.image)), categories, services, featuredServices, businesses,
    homeProviders, hasPopularProviders, deals, addresses, hasUnreadNotifications: notifications.some(item => item.unread) }
}

export async function loadHomeData(options: { force?: boolean; language?: AppLanguage } = {}) {
  const language = options.language ?? await getAppLanguage()
  const key = `home:${await cacheUser()}:${language}`
  const value = await cachedResource(key, 60_000, () => fetchHomeData(language), {
    force: options.force,
    maxStaleMs: 24 * 60 * 60_000,
    persist: true,
  })
  homePreview = { language, businesses: [...value.homeProviders, ...value.businesses] }
  return value
}

export async function searchServices(search: string) {
  const language = await getAppLanguage()
  const rows = await request<Record<string, unknown>[]>('global-search', {
    method: 'POST', language,
    form: { search, serviceSetupImageSize: '375_240', serviceImageSize: '100_100' },
  })
  return rows.map(item => mapService(item, undefined, language))
}

export async function searchBusinesses(search: string) {
  return groupBusinesses(await searchServices(search))
}

function mapServiceListings(rows: Record<string, unknown>[], categories?: HomeCategory[], language = currentAppLanguage()) {
  if (!Array.isArray(rows)) return []
  const listings = new Map<number, HomeService>()
  for (const row of rows) {
    const service = mapService(row, categories, language)
    if (service.serviceVendorMapId > 0 && service.vendorId > 0) listings.set(service.serviceVendorMapId, service)
  }
  return [...listings.values()]
}

export async function loadServiceCatalogPage(page: number, sort: ServiceCatalogSort, signal: AbortSignal, locale?: AppLanguage) {
  const language = locale ?? await getAppLanguage()
  const limit = 20
  const params = { page, limit, sort_by: sort, serviceSetupImageSize: '164_164', serviceImageSize: '164_164' }
  if (signal.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' })
  const result = await cachedResource(`catalog:${language}:${sort}:${page}`, 2 * 60_000, () =>
    request<ServicePage>('featured-services-List', { method: 'POST', query: params, form: params, language }), {
    maxStaleMs: 15 * 60_000,
  })
  const rows = result.data ?? []
  // The row count also works with deployments that undercount grouped offers.
  return { services: mapServiceListings(rows, undefined, language), hasMore: rows.length >= (Number(result.limit) || limit) }
}

export async function loadCategoryBusinesses(categoryId: number, signal: AbortSignal, locale?: AppLanguage) {
  if (!Number.isInteger(categoryId) || categoryId <= 0) throw new Error('This category is unavailable.')
  return loadProviderCatalog(signal, categoryId, locale)
}

export async function loadProviderCatalog(signal: AbortSignal, categoryId?: number, locale?: AppLanguage) {
  const language = locale ?? await getAppLanguage()
  if (signal.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' })
  return cachedResource(`provider-catalog:${language}:${categoryId ?? 'all'}`, 2 * 60_000, async () => {
  const limit = 100
  const services = new Map<string, HomeService>()
  for (let page = 1; ; page += 1) {
    const params = { page, service_id: 0, sort_by: 'recently_added', limit, provider_directory: 1,
      ...(categoryId !== undefined && { category_id: categoryId, provider_category_id: categoryId }) }
    const result = await request<ServicePage>('featured-services-List', { method: 'POST', query: params, form: params, signal, language })
    const rows = result.data ?? []
    const previousSize = services.size
    for (const service of mapServiceListings(rows, undefined, language)) services.set(service.id, service)
    // Check the page itself since older deployments can undercount grouped results.
    if (rows.length < (Number(result.limit) || limit) || services.size === previousSize) break
  }
    return groupBusinesses([...services.values()], language).map(business => ({
      ...business,
      category: providerCategoryName(business.raw.provider_categories, language, categoryId) || business.category,
    }))
  }, { maxStaleMs: 15 * 60_000 })
}

function providerCategoryName(rows: unknown, language: AppLanguage, categoryId?: number) {
  if (!Array.isArray(rows)) return ''
  const categories = rows.filter((row): row is Record<string, unknown> => row !== null && typeof row === 'object')
  const selected = categories.find(row => Number(row.category_id) === categoryId) ?? categories[0]
  return selected ? localized(selected, 'name', language) : ''
}

export async function getServiceDetails(id: number, locale?: AppLanguage) {
  const language = locale ?? await getAppLanguage()
  return cachedResource(`service-details:${language}:${id}`, 5 * 60_000, async () => {
    const row = await request<Record<string, unknown>>('vendor-details', { method: 'POST', language, query: { service_vendor_mapp_id: id, serviceSetupImageSize: '375_240', userImageSize: '100_100' }, form: { service_vendor_mapp_id: id, serviceSetupImageSize: '375_240', userImageSize: '100_100' } })
    const service = mapService(row, undefined, language)
    return { ...service, image: businessServicePhotos(row)[0] || service.image }
  }, { maxStaleMs: 30 * 60_000 })
}

function usableCatalogImage(photo: string) {
  return /^https?:\/\/[^/?#]+\/[^?#]+/i.test(photo)
    && !/\/(?:default[-_]?image|deafult_user|default_user|placeholder|no[-_]?image)\./i.test(photo)
}

function businessServicePhotos(row: Record<string, unknown>) {
  const photos = ['service_image_url', 'service_setup_image_url', 'image_url', 'image'].map(key => imageFrom(row[key]))
  for (const [field, files] of [['all_service_images', 'service_image'], ['all_service_images_small', 'service_image_small']]) {
    const filenames = stringValue(row[files]).split(',').map(name => name.trim())
    const urls = Array.isArray(row[field]) ? row[field] : [row[field]]
    urls.forEach((entry, index) => {
      const url = imageFrom(entry)
      const filename = filenames[index] || ''
      const root = url.match(/^(https?:\/\/[^/?#]+)\/?$/i)
      // Older ServiceSetup accessors return the storage root alongside the saved filenames.
      photos.push(imageFrom(filename))
      if (root && /^[\w.-]+\.(?:avif|gif|heic|jpe?g|png|webp)$/i.test(filename)) {
        photos.push(`${root[1]}/service_setup/main/${encodeURIComponent(filename)}`)
      } else if (!root) {
        photos.push(url)
      }
    })
    photos.push(...filenames.map(imageFrom))
  }
  return [...new Set(photos)].filter(usableCatalogImage)
}

/** vendor-details identifies a service mapping; vendor-service-offered is scoped to a vendor and category. */
export async function getBusinessDetails(vendorId: number, locale?: AppLanguage): Promise<BusinessDetails> {
  if (!Number.isInteger(vendorId) || vendorId <= 0) throw new Error('This business is unavailable.')
  const language = locale ?? await getAppLanguage()
  return cachedResource(`business-details:${language}:${vendorId}`, 2 * 60_000,
    () => fetchBusinessDetails(vendorId, language), { maxStaleMs: 15 * 60_000 })
}

async function fetchBusinessDetails(vendorId: number, language: AppLanguage): Promise<BusinessDetails> {
  const menu = await getVendorMenu(vendorId, language).catch(cause => {
    if (cause instanceof HelpyApiError && cause.status === 404) return undefined
    throw cause
  })
  const home = menu?.provider ? undefined : await loadHomeData({ language })
  const business = home?.homeProviders.find(item => item.id === vendorId) ?? home?.businesses.find(item => item.id === vendorId)
  const pages = home
    ? await Promise.all(home.categories.map(category => request<Record<string, unknown>[]>('vendor-service-offered', {
      method: 'POST', language,
      form: { vendor_id: vendorId, category_id: category.id, serviceSetupImageSize: '375_240', userImageSize: '100_100' },
    }))) : []
  const rows = pages.flat().concat(menu?.sections.flatMap(section => section.services) ?? [], menu?.uncategorized ?? [])
  if (!menu?.provider && !business && !rows.length) throw new Error('This business is no longer available.')

  const firstId = numberValue(value(rows[0] || {}, 'service_vendor_mapp_id', 'id'))
  const detail = !menu?.provider && firstId ? await getServiceDetails(firstId, language).catch(() => undefined) : undefined
  if (detail?.vendorId && detail.vendorId !== vendorId) throw new Error('Unable to load this business.')
  const base = business || (detail && groupBusinesses([detail], language)[0])
  const profile = menu?.provider ?? (detail?.raw.created_by && typeof detail.raw.created_by === 'object'
    ? detail.raw.created_by as Record<string, unknown> : base?.raw || {})
  const logo = providerImage(profile) || base?.image || ''
  const homeServices = new Map(business?.services.map(service => [service.serviceVendorMapId, service.raw]))
  const sectionRows = new Map<number, Record<string, unknown>>()
  const sections = menu?.sections || []
  sections.flatMap(section => section.services).concat(menu?.uncategorized || []).forEach(row => {
    sectionRows.set(numberValue(value(row, 'service_vendor_mapp_id', 'id')), row)
  })
  const services = new Map<number, BusinessService>()
  for (const row of rows) {
    const service = mapService({ ...row, vendor_id: vendorId, created_by: profile }, home?.categories, language)
    const id = service.serviceVendorMapId
    if (!id || services.has(id)) continue
    const photoRows = [row, sectionRows.get(id), id === detail?.serviceVendorMapId ? detail.raw : undefined, homeServices.get(id)]
    const photos = [...new Set(photoRows.flatMap(source => source ? businessServicePhotos(source) : []))]
    services.set(id, { ...service, photos })
  }

  const groups: BusinessServiceGroup[] = []
  for (const section of sections) {
    const ids = new Set(section.services.map(row => numberValue(value(row, 'service_vendor_mapp_id', 'id'))))
    for (const service of services.values()) {
      if (Number(service.raw.section_id) === section.id) ids.add(service.serviceVendorMapId)
    }
    const group = [...ids].flatMap(id => services.get(id) || [])
    if (group.length) {
      groups.push({ id: section.id, name: localized(section, 'name', language) || appText(language, 'Services'), services: group })
      group.forEach(service => services.delete(service.serviceVendorMapId))
    }
  }
  if (services.size) groups.push({ id: 0, name: appText(language, groups.length ? 'More services' : 'Services'), services: [...services.values()] })

  const about = localized(profile, 'about_me', language) || localized(base?.raw || {}, 'about_me', language)
  return {
    id: vendorId,
    name: localized(profile, 'name', language) || base?.name || localized(rows[0] || {}, 'created_by_name', language) || appText(language, 'Service provider'),
    category: providerCategoryName(menu?.provider_categories, language) || base?.category || groups[0]?.services[0]?.category || appText(language, 'Services'),
    image: logo,
    rating: numberValue(value(profile, 'rateing', 'rating', 'average_rating'), base?.rating),
    about: clean(about),
    groups,
  }
}

async function getVendorMenu(vendorId: number, language: AppLanguage) {
  return cachedResource(`vendor-menu:${language}:${vendorId}`, 2 * 60_000, () => request<{
    provider?: Record<string, unknown>
    provider_categories?: Record<string, unknown>[]
    sections: { id: number; name: string; name_ar?: string; services: Record<string, unknown>[] }[]
    uncategorized: Record<string, unknown>[]
  }>('vendor-menu', { language, query: { vendor_id: vendorId, serviceSetupImageSize: '375_240', userImageSize: '100_100' } }),
  { maxStaleMs: 15 * 60_000 })
}

export type CheckoutItem = { service_vendor_mapp_id: number; quantity: number }
export type CheckoutQuote = {
  total_minor: number
  duration_minutes: number
  vendor_branch_id: number | null
  digital_booking?: boolean
  tap_checkout?: boolean
  services: (CheckoutItem & { total_minor: number; duration_minutes: number })[]
}

export async function getCartAvailability(services: CheckoutItem[], date: string, branchId?: number, promoCodeId?: number) {
  return request<CheckoutQuote & { slots: {
    date: string
    slot: string
    booking_date_time: string
    booking_end_datetime: string
  }[] }>('checkout-availability', {
    json: { services, date, vendor_branch_id: branchId, promo_code_id: promoCodeId },
  })
}

export async function confirmSandboxBooking(input: {
  services: CheckoutItem[]
  providerId: number
  bookingType: number
  branchId?: number
  addressId?: number
  location: string
  start: string
  end: string
  expectedTotalMinor: number
  promoCodeId?: number
}) {
  const profile = await getProfile()
  const booking = await request<Record<string, unknown>>('add-booking', {
    json: {
      services: input.services,
      service_vendor_mapp_id: input.services[0]?.service_vendor_mapp_id,
      user_id: profile.id,
      provider_id: input.providerId,
      booking_type: input.bookingType,
      vendor_branch_id: input.branchId,
      booking_date_time: input.start,
      booking_end_datetime: input.end,
      booking_address_id: input.addressId,
      location: input.location,
      payment_type: 'wallet',
      expected_total_minor: input.expectedTotalMinor,
      promo_code_id: input.promoCodeId,
    },
  })
  const id = stringValue(booking.booking_id)
  if (!id) throw new Error('Unable to confirm the booking.')
  return id
}

export async function loadAddresses() {
  const language = await getAppLanguage()
  return cachedResource(`addresses:${await cacheUser()}:${language}`, 30_000, async () => {
    const rows = await request<Record<string, unknown>[]>('get-addresses', { language })
    return rows.map(row => mapAddress(row, language))
  }, { maxStaleMs: 2 * 60_000 })
}

export async function getStates(): Promise<HelpyState[]> {
  const rows = await request<Record<string, unknown>[]>('get-state')
  return rows.map(item => ({
    id: numberValue(value(item, 'id', 'state_id')),
    name: localized(item, 'name', 'en') || 'Municipality',
    nameAr: stringValue(value(item, 'name_ar', 'name_arabic')),
  })).filter(item => item.id > 0)
}

export async function getCities(stateId: number, options: { force?: boolean } = {}): Promise<HelpyCity[]> {
  if (!options.force && cityCache.has(stateId)) return cityCache.get(stateId) || []
  const rows = await request<Record<string, unknown>[]>('get-city', { method: 'POST', form: { state_id: stateId } })
  const cities = rows.map(item => {
    const latitude = Number(value(item, 'latitude', 'latitute', 'lat'))
    const longitude = Number(value(item, 'longitude', 'longtitude', 'lng', 'lon'))
    return {
      id: numberValue(value(item, 'id', 'city_id')),
      name: localized(item, 'name', 'en') || 'Area',
      nameAr: stringValue(value(item, 'name_ar', 'name_arabic')),
      stateId: numberValue(value(item, 'state_id'), stateId),
      latitude: Number.isFinite(latitude) ? latitude : undefined,
      longitude: Number.isFinite(longitude) ? longitude : undefined,
    }
  }).filter(item => item.id > 0)
  cityCache.set(stateId, cities)
  return cities
}

export async function storeAddress(input: HelpyAddressInput) {
  return persistAddress(input).finally(() => {
    invalidateApiCache('addresses:')
    invalidateApiCache('home:')
  })
}

function persistAddress(input: HelpyAddressInput, userAddressId?: string) {
  return request<Record<string, unknown>>('store-address', {
    method: 'POST',
    multipart: {
      user_address_id: userAddressId,
      address: input.address,
      address_ar: '',
      flat_or_building: input.buildingNumber,
      flat_or_building_ar: '',
      locality_or_street: input.street,
      locality_or_street_ar: '',
      landmark: input.landmark || '',
      landmark_ar: '',
      postal_code: input.zone,
      city_id: input.cityId,
      state_id: input.stateId,
      country_id: input.countryId ?? QATAR_COUNTRY_ID,
      address_type: input.addressType,
      is_default: input.isDefault ? 1 : 0,
      // The model exposes these canonical columns. The checked backend source
      // currently omits them from store(); keeping them here avoids another
      // client change when the server starts persisting map coordinates.
      latitude: input.latitude ?? DOHA.latitude,
      latitute: input.latitude ?? DOHA.latitude,
      longitude: input.longitude ?? DOHA.longitude,
    },
  })
}

/** The backend exposes no separate update route; store-address is its add/update upsert. */
export async function updateAddress(input: HelpyAddressInput & { id: string }) {
  return persistAddress(input, input.id).finally(() => {
    invalidateApiCache('addresses:')
    invalidateApiCache('home:')
  })
}

export async function deleteAddress(id: string) {
  return request<unknown>(`delete-address/${encodeURIComponent(id)}`, { method: 'DELETE' })
    .finally(() => {
      invalidateApiCache('addresses:')
      invalidateApiCache('home:')
    })
}

export async function getProfile(accessToken?: string): Promise<HelpyProfile> {
  const load = async () => {
    const raw = await request<Record<string, unknown>>('get-user-profile', { accessToken, query: { userImageSize: '100_100' } })
    const wallet = raw.wallet && typeof raw.wallet === 'object' ? raw.wallet as Record<string, unknown> : {}
    return {
      id: numberValue(value(raw, 'id', 'user_id')),
      name: stringValue(value(raw, 'name_english', 'name')),
      nameAr: stringValue(raw.name_ar),
      email: stringValue(raw.email),
      phone: stringValue(raw.phone_number),
      about: stringValue(value(raw, 'about_me_english', 'about_me')),
      image: imageFrom(value(raw, 'user_profile_image_url', 'profile_photo')),
      walletBalance: numberValue(value(wallet, 'balance', 'wallet_balance', 'amount')),
      raw,
    }
  }
  if (accessToken) return load()
  return cachedResource(`profile:${await cacheUser()}`, 30_000, load, { maxStaleMs: 2 * 60_000 })
}

export async function updateProfile(input: { name: string; email: string; phone: string; about: string; nameAr?: string; photo?: PhotoUpload }) {
  return request<Record<string, unknown>>('update-user-profile', {
    method: 'POST',
    multipart: { name: input.name, name_ar: input.nameAr ?? '', email: input.email, phone_number: input.phone, about_me: input.about, profile_photo: input.photo },
  }).finally(() => invalidateApiCache('profile:'))
}

export async function updateCustomerLanguage(language: AppLanguage) {
  await request('user-language', { form: { language } })
}

export async function deleteCustomerAccount() {
  await request('delete-account', { method: 'POST' })
}

export async function getCustomerPolicies(signal?: AbortSignal, language?: AppLanguage): Promise<CustomerPolicy[]> {
  const locale = language ?? await getAppLanguage()
  if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' })
  return cachedResource(`policies:${locale}`, 60 * 60_000, async () => {
    const raw = await request<Record<string, unknown>>('policy', { public: true, language: locale })
    const fields = {
      terms: 'customer-terms-of-service',
      privacy: 'customer-privacy-policy',
      cancellation: 'customer-cancellation-policy',
      faq: 'customer-faqs',
    } as const
    return (Object.keys(fields) as CustomerPolicy['key'][]).flatMap(key => {
      // The API can return its database language suffix, but the web routes expect /ar.
      const url = stringValue(raw[fields[key]]).trim().replace(/\/_ar\/?$/i, '/ar')
      return /^https?:\/\/[^\s/]+\/[^\s]+$/i.test(url) ? [{ key, url }] : []
    })
  }, { persist: true, maxStaleMs: 24 * 60 * 60_000 })
}

export async function getWalletHistory(signal?: AbortSignal, language?: AppLanguage): Promise<WalletTransaction[]> {
  const rows = await request<Record<string, unknown>[]>('wallet-history', { signal, language })
  return rows.flatMap(row => {
    const type = row.type
    const id = stringValue(value(row, 'id', 'transaction_id'))
    const amount = numberValue(row.amount, NaN)
    if (!id || row.amount == null || row.amount === '' || !Number.isFinite(amount) || (type !== 'credit' && type !== 'debit')) return []
    return [{ id, type, amount: Math.abs(amount), description: clean(row.description), date: stringValue(value(row, 'formatted_created_at', 'created_at')) }]
  })
}

export async function getFavoriteServices(accessToken: string, signal?: AbortSignal): Promise<HomeService[]> {
  const language = await getAppLanguage()
  if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' })
  return cachedResource(`favorites:${await cacheUser()}:${language}`, 30_000, async () => {
    const rows = await request<Record<string, unknown>[]>('my-favorites', { accessToken, language,
      query: { serviceSetupImageSize: '375_240' },
    })
    return rows.flatMap(row => {
      if (!row.service_setup || typeof row.service_setup !== 'object') return []
      const setup = row.service_setup as Record<string, unknown>
      const id = numberValue(row.service_vendor_mapp_id)
      if (id <= 0 || !Number.isSafeInteger(id) || numberValue(setup.service_vendor_mapp_id) !== id) return []
      const service = mapService(setup, undefined, language)
      return [{ ...service, image: businessServicePhotos(setup)[0] || service.image }]
    })
  }, { maxStaleMs: 2 * 60_000 })
}

const favoriteWrites = new Map<string, Promise<HomeService[]>>()

export function setServiceFavorite(accessToken: string, service: HomeService, saved: boolean) {
  const previous = favoriteWrites.get(accessToken)
  const task = (previous?.catch(() => undefined) ?? Promise.resolve()).then(async () => {
    const serviceId = service.serviceVendorMapId
    if (![serviceId, service.vendorId].every(id => Number.isSafeInteger(id) && id > 0)) {
      throw new HelpyApiError('This service is currently unavailable.', 400)
    }
    const current = await getFavoriteServices(accessToken)
    if (current.some(item => item.serviceVendorMapId === serviceId) === saved) return current
    const profile = await getProfile(accessToken)
    if (!Number.isSafeInteger(profile.id) || profile.id <= 0 || accessToken !== await readAccessToken()) {
      throw new HelpyApiError('Your session has expired. Please sign in again.', 401)
    }
    await request('favorites-add-remove', { accessToken, form: {
      service_vendor_mapp_id: serviceId, provider_id: service.vendorId, user_id: profile.id,
    } })
    invalidateApiCache('favorites:')
    return getFavoriteServices(accessToken)
  }).finally(() => { if (favoriteWrites.get(accessToken) === task) favoriteWrites.delete(accessToken) })
  favoriteWrites.set(accessToken, task)
  return task
}

function mapBooking(raw: Record<string, unknown>, language: AppLanguage): HelpyBooking {
  const asRecord = (input: unknown) => input && typeof input === 'object' && !Array.isArray(input)
    ? input as Record<string, unknown> : {}
  const items = Array.isArray(raw.booking_items) ? raw.booking_items.map(asRecord) : []
  const item = items[0] ?? {}
  const setup = asRecord(item.service_setup)
  const creator = asRecord(setup.created_by)
  const snapshot = asRecord(raw.vendor_snapshot)
  const bookingDetail = asRecord(raw.booking_detail)
  const savedAddress = asRecord(bookingDetail.user_address)
  const actions = asRecord(raw.customer_actions)
  const id = stringValue(value(raw, 'booking_id', 'id'))
  const localStart = stringValue(raw.booking_local_date_time)
  const appointmentStart = localStart || stringValue(raw.booking_date_time)
  const appointmentEnd = stringValue(value(raw, 'booking_local_end_datetime', 'booking_end_datetime'))
  const total = numberValue(value(raw, 'final_price', 'total_amount', 'payable_amount', 'total_price')
    ?? value(item, 'final_price', 'total_price'))
  const lineAmounts = items.map(line => numberValue(line.final_price, -1))
  const hasLineAmounts = lineAmounts.every(amount => amount >= 0)
    && lineAmounts.reduce((sum, amount) => sum + Math.round(amount * 100), 0) === Math.round(total * 100)
  const services = items.map((line, index): BookingService => {
    const service = asRecord(line.service_setup)
    return {
      name: (language === 'ar' ? stringValue(value(line, 'service_name_ar', 'name_ar') || service.name_ar) : '')
        || localized(line, 'service_name', language) || localized(line, 'name', language)
        || localized(service, 'name', language) || appText(language, 'Booked service'),
      image: businessServicePhotos(service)[0],
      serviceVendorMapId: numberValue(value(line, 'service_vendor_mapp_id') || value(service, 'service_vendor_mapp_id')),
      quantity: numberValue(line.quantity, 1),
      // Legacy booking items repeat the price of the whole appointment.
      price: hasLineAmounts ? lineAmounts[index] : items.length === 1 && total > 0 ? total : undefined,
    }
  })
  return {
    id,
    reference: stringValue(value(raw, 'unique_booking_id'), `#${id}`),
    service: services[0]?.name || localized(snapshot, 'name', language) || appText(language, 'Booked service'),
    provider: (language === 'ar' ? stringValue(value(item, 'provider_name_ar', 'vendor_name_ar') || creator.name_ar) : '')
      || localized(item, 'provider_name', language) || localized(item, 'vendor_name', language)
      || localized(creator, 'name', language) || localized(raw, 'provider_name', language) || appText(language, 'Service provider'),
    providerId: numberValue(value(raw, 'provider_id') || value(item, 'provider_id') || creator.id),
    services,
    date: localStart || stringValue(value(raw, 'booking_date', 'selected_date', 'service_date') || appointmentStart),
    time: localStart || stringValue(value(raw, 'booking_time', 'selected_time', 'slot') || appointmentStart),
    appointmentStart: appointmentStart || undefined,
    appointmentEnd: appointmentEnd || undefined,
    branchName: localized(raw, 'booking_branch_name', language) || undefined,
    status: ({ requested: 'Booking requested', declined: 'Request declined', expired: 'Request expired' }[String(raw.vendor_acceptance)] as string | undefined)
      || stringValue(value(raw, 'booking_status_label', 'booking_status_lable', 'booking_status_text', 'status_text'))
      || ({ 0: 'Upcoming', 1: 'In progress', 2: 'Completed', 3: 'Cancelled', 4: 'Rejected', 5: 'Awaiting payment' }[numberValue(raw.booking_status, -1)] || 'Booking'),
    price: total,
    image: services[0]?.image ?? '',
    address: (language === 'ar' ? stringValue(raw.booking_branch_address_ar) : '')
      || localized(snapshot, 'address', language) || localized(raw, 'user_address', language)
      || localized(raw, 'service_address', language) || localized(raw, 'address', language) || localized(savedAddress, 'address', language),
    reviewed: raw.is_review_added === true || Number(raw.is_review_added) === 1 || Boolean(raw.review),
    customerActions: { cancel: actions.cancel === true, reschedule: actions.reschedule === true },
    raw,
  }
}

export async function getBookings(locale?: AppLanguage, options: { status?: number; accessToken?: string } = {}) {
  const language = locale ?? await getAppLanguage()
  const rows = await request<Record<string, unknown>[]>('booking-list', {
    language, accessToken: options.accessToken,
    query: {
      serviceSetupImageSize: '375_240', userImageSize: '100_100',
      ...(options.status !== undefined ? { status: options.status } : {}),
    },
  })
  return rows.map(row => mapBooking(row, language))
}

export async function getBookingDetails(id: string, locale?: AppLanguage, signal?: AbortSignal) {
  const language = locale ?? await getAppLanguage()
  const rows = await request<Record<string, unknown>[]>('get-booking-details', {
    language, signal, query: { booking_id: id, serviceSetupImageSize: '375_240', userImageSize: '100_100' },
  })
  return rows[0] ? mapBooking(rows[0], language) : undefined
}

export async function getBookingRescheduleTimes(bookingId: string, date: string) {
  const rows = await request<{
    slot: string
    date: string
    booking_date_time: string
    booking_end_datetime: string
  }[]>('get-booking-reschedule-times', { query: { booking_id: bookingId, date } })
  return rows.map(row => ({
    slot: row.slot, date: row.date, isAvailable: true,
    bookingStart: row.booking_date_time, bookingEnd: row.booking_end_datetime,
  }))
}

export function rescheduleBooking(bookingId: string, start: string, end: string) {
  return request<unknown>('reschedule-booking', { form: {
    booking_id: bookingId, booking_date_time: start, booking_end_datetime: end,
  } })
}

export type BookingCancellationReason = { id: number; label: string }

export async function getBookingCancellationReasons(): Promise<BookingCancellationReason[]> {
  const language = await getAppLanguage()
  return cachedResource(`cancellation-reasons:${language}`, 60 * 60_000, async () => {
    const rows = await request<Record<string, unknown>[]>('get-booking-cancel-reason-list', { language })
    return rows.map(row => ({ id: Number(row.booking_cancel_reason_id), label: localized(row, 'reason', language) }))
      .filter(reason => Number.isSafeInteger(reason.id) && reason.id > 0 && reason.label)
  }, { persist: true, maxStaleMs: 24 * 60 * 60_000 })
}

export function cancelBooking(bookingId: string, reasonId: number) {
  return request<unknown>('cancel-booking', { form: { booking_id: bookingId, booking_cancel_reason_id: reasonId, self_service: 1 } })
}

export async function submitBookingReview(booking: HelpyBooking, rating: number, review: string) {
  const serviceIds = [...new Set(booking.services.map(service => service.serviceVendorMapId).filter(id => id > 0))]
  if (!booking.providerId || !serviceIds.length) throw new Error('Review details are unavailable for this booking.')
  const form: Record<string, string | number> = {
    booking_id: booking.id, provider_id: booking.providerId, rating, review: review.trim(),
  }
  serviceIds.forEach((id, index) => { form[`service_vendor_mapp_id[${index}]`] = id })
  await request<unknown>('add-review', { method: 'POST', form })
}

export async function sendBookingSupport(input: { reference: string; name: string; email: string; message: string }) {
  await sendCustomerSupport({ ...input, message: `Booking ${input.reference}\n\n${input.message.trim()}` })
}

export async function sendCustomerSupport({ name, email, message }: { name: string; email: string; message: string }) {
  await request('contact-us', { form: { name: name.trim(), email: email.trim(), message: message.trim() } })
}

export async function getNotifications(): Promise<HelpyNotification[]> {
  const language = await getAppLanguage()
  return cachedResource(`notifications:${await cacheUser()}:${language}`, 15_000, async () => {
    const rows = await request<Record<string, unknown>[]>('get-notification-history-list', { language })
    return rows.map(raw => ({
      id: stringValue(value(raw, 'notification_history_id', 'id')),
      title: localized(raw, 'title', language) || localized(raw, 'notification_title', language) || appText(language, 'Helpy update'),
      message: localized(raw, 'message', language) || localized(raw, 'body', language) || localized(raw, 'description', language),
      createdAt: stringValue(value(raw, 'created_at', 'created_at_formatted')),
      unread: !['1', 'true', 'read'].includes(stringValue(value(raw, 'is_read', 'status')).toLowerCase()),
      bookingId: stringValue(value(raw, 'booking_id')) || undefined,
      raw,
    }))
  }, { maxStaleMs: 2 * 60_000 })
}

export async function markNotificationRead(id: string) {
  return request<unknown>('notification-mark-as-read', { method: 'POST', form: { notification_history_id: id } })
    .finally(() => {
      invalidateApiCache('notifications:')
      invalidateApiCache('home:')
    })
}

export async function markAllNotificationsRead() {
  return request<unknown>('notification-mark-all-as-read', { method: 'POST' })
    .finally(() => {
      invalidateApiCache('notifications:')
      invalidateApiCache('home:')
    })
}

export async function logout() {
  return request<unknown>('logout', { method: 'POST', form: { device_id: await getOrCreateDeviceId() } })
}

export async function saveCustomerDeviceToken(accessToken: string, platform: 'ios' | 'android', token: string) {
  const data = await request<{ registered: boolean }>('customer-device-token', {
    accessToken,
    method: 'POST',
    form: { device_type: platform, device_id: await getOrCreateDeviceId(), device_token: token },
  })
  if (Boolean(data?.registered) !== Boolean(token)) throw new Error('Helpy couldn’t update device notifications.')
}

export type LiveActivityArtwork = { pending?: string; confirmed?: string; logo?: string }

export async function saveBookingLiveActivity(accessToken: string, input: {
  bookingId: string; activityId: string; token: string; language: AppLanguage; artwork?: LiveActivityArtwork
}) {
  const form: Record<string, string> = {
    booking_id: input.bookingId, activity_id: input.activityId, push_token: input.token,
    device_id: await getOrCreateDeviceId(), language: input.language,
  }
  for (const [key, value] of Object.entries(input.artwork ?? {})) {
    if (value) form[`artwork[${key}]`] = value
  }
  return request('booking-live-activity', { accessToken, form })
}

export type ServiceBranch = { id: number; name: string; name_ar?: string; address: string; address_ar?: string; price_minor: number; duration_minutes: number }

export async function getServiceBranches(serviceVendorMapId: number) {
  const language = await getAppLanguage()
  try {
    return await cachedResource(`service-branches:${language}:${serviceVendorMapId}`, 10 * 60_000, async () => {
      const { branches } = await request<{ branches: ServiceBranch[] }>(`services/${serviceVendorMapId}/branches`, { language })
      return branches.map(branch => ({ ...branch, name: localized(branch, 'name', language), address: localized(branch, 'address', language) }))
    }, { maxStaleMs: 60 * 60_000 })
  } catch (cause) {
    if (cause instanceof HelpyApiError && cause.status === 404) return []
    throw cause
  }
}

export async function getVendorAvailability(vendorId: number, serviceVendorMapId: number, date: string, branchId?: number) {
  return request<{ slot: string; date: string; isAvailable: number | boolean; isBooked?: number }[]>('vendor-availability', {
    method: 'POST',
    form: { vendor_id: vendorId, service_vendor_mapp_id: serviceVendorMapId, date, ...(branchId ? { vendor_branch_id: branchId } : {}) },
  })
}

function parseDealQuote(row: Record<string, unknown>, serviceVendorMapId: number): DealQuote | undefined {
  const promoCodeId = numberValue(row.promo_code_id)
  const originalPrice = numberValue(value(row, 'original_price', 'total_price'))
  const price = numberValue(row.final_price)
  if (serviceVendorMapId <= 0 || promoCodeId <= 0 || price <= 0 || price >= originalPrice) return undefined
  return { promoCodeId, originalPrice, price }
}

export async function getDealQuote(serviceVendorMapId: number, promoCodeId: number, branchId?: number) {
  const result = await request<Record<string, unknown>>(`services/${serviceVendorMapId}/home-deals/${promoCodeId}`, {
    query: branchId ? { vendor_branch_id: branchId } : undefined,
  })
  const quote = parseDealQuote(result, serviceVendorMapId)
  if (!quote || quote.promoCodeId !== promoCodeId) throw new Error('This deal is no longer available.')
  return quote
}
