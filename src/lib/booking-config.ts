import Constants from 'expo-constants'

export const localBookingPayments = Constants.expoConfig?.extra?.localBookingPayments === true
export const sandboxServerBookings = localBookingPayments &&
  /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(?=[:/]|$)/i.test(process.env.EXPO_PUBLIC_HELPY_API_BASE || '')
