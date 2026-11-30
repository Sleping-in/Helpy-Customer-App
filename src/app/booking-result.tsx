import { Redirect, useLocalSearchParams } from 'expo-router'

export default function BookingResultRedirect() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  return <Redirect href={id ? { pathname: '/booking-detail', params: { id } } : '/(tabs)/bookings'} />
}
