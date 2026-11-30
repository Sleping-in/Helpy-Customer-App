import Constants from 'expo-constants'
import { Platform, StyleSheet, View } from 'react-native'
import MapView, { Marker } from 'react-native-maps'
import type { TrackingPoint } from '../../lib/booking-tracking'
import { colors } from '../../lib/theme'

const enabled = Platform.OS === 'ios' || (Platform.OS === 'android' && Constants.expoConfig?.extra?.androidMapsEnabled === true)

export type TrackingMapProps = {
  destination?: TrackingPoint
  provider?: TrackingPoint
  destinationLabel: string
  providerLabel: string
}

export default function BookingTrackingMap({ destination, provider, destinationLabel, providerLabel }: TrackingMapProps) {
  const focus = destination ?? provider
  if (!enabled || !focus) return null
  const other = provider ?? focus

  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.frame}>
    <MapView style={StyleSheet.absoluteFill} pointerEvents="none"
      region={{
        latitude: (focus.latitude + other.latitude) / 2,
        longitude: (focus.longitude + other.longitude) / 2,
        latitudeDelta: Math.max(0.006, Math.abs(focus.latitude - other.latitude) * 1.8),
        longitudeDelta: Math.max(0.008, Math.abs(focus.longitude - other.longitude) * 1.8),
      }}
      scrollEnabled={false} zoomEnabled={false} pitchEnabled={false} rotateEnabled={false} toolbarEnabled={false}>
      {destination ? <Marker coordinate={destination} title={destinationLabel} pinColor={colors.ink} /> : null}
      {provider ? <Marker coordinate={provider} title={providerLabel} pinColor={colors.blue} /> : null}
    </MapView>
  </View>
}

const styles = StyleSheet.create({
  frame: { height: 152, backgroundColor: colors.categoryTint },
})
