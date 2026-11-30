import { usePathname } from 'expo-router'
import { Tabs } from 'expo-router/js-tabs'
import { NativeTabs } from 'expo-router/unstable-native-tabs'
import { useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { AndroidTabBar } from '../../components/AndroidTabBar'
import { FloatingBookingChat } from '../../components/booking/BookingChatButton'
import { FirebaseBookingNotifications } from '../../components/FirebaseRuntime'
import { CartPill, nativeCartDock } from '../../components/booking/CartPill'
import { useAppLanguage } from '../../lib/app-language'
import { useActiveCheckoutVendor } from '../../lib/booking'
import { colors } from '../../lib/theme'

const BLUE = colors.blue
const MUTED = '#7b8aa3'

export default function TabsLayout() {
  const { t } = useAppLanguage()
  const pathname = usePathname()
  const activeCheckout = useActiveCheckoutVendor()
  const [androidTabBarHeight, setAndroidTabBarHeight] = useState(0)
  const cartVisible = (pathname === '/' || pathname === '/services') && activeCheckout > 0
  return <View style={styles.tabs}>
    {Platform.OS !== 'ios' ? <Tabs backBehavior="history"
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}
      tabBar={Platform.OS === 'android' ? props => <AndroidTabBar {...props} onHeightChange={setAndroidTabBarHeight} /> : undefined}>
      <Tabs.Screen name="index" options={{ title: t('Home') }} />
      <Tabs.Screen name="services" options={{ title: t('Services') }} />
      <Tabs.Screen name="bookings" options={{ title: t('Bookings') }} />
      <Tabs.Screen name="profile" options={{ title: t('Profile') }} />
    </Tabs> : <NativeTabs
      backgroundColor="#ffffff"
      tintColor={BLUE}
      iconColor={{ default: MUTED, selected: BLUE }}
      labelStyle={{ default: { color: MUTED, fontSize: 10, fontWeight: '400' }, selected: { color: BLUE, fontSize: 10, fontWeight: '600' } }}
      shadowColor="#e4edf8"
      blurEffect="none"
      disableTransparentOnScrollEdge
      minimizeBehavior="never"
    >
      {nativeCartDock && cartVisible ? <NativeTabs.BottomAccessory>
        <CartPill vendorId={activeCheckout} dock />
      </NativeTabs.BottomAccessory> : null}
      <NativeTabs.Trigger name="index" accessibilityLabel={t('Home')} disableScrollToTop>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md={{ default: 'home', selected: 'home' }} selectedColor={BLUE} />
        <NativeTabs.Trigger.Label>{t('Home')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="services" accessibilityLabel={t('Services')}>
        <NativeTabs.Trigger.Icon sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }}
          md="grid_view" selectedColor={BLUE} />
        <NativeTabs.Trigger.Label>{t('Services')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="bookings" accessibilityLabel={t('Bookings')}>
        <NativeTabs.Trigger.Icon sf={{ default: 'calendar', selected: 'calendar' }} md={{ default: 'calendar_month', selected: 'calendar_month' }} selectedColor={BLUE} />
        <NativeTabs.Trigger.Label>{t('Bookings')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile" accessibilityLabel={t('Profile')}>
        <NativeTabs.Trigger.Icon sf={{ default: 'person', selected: 'person.fill' }} md={{ default: 'person_outline', selected: 'person' }} selectedColor={BLUE} />
        <NativeTabs.Trigger.Label>{t('Profile')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>}
    <FloatingBookingChat cartVisible={cartVisible}
      tabBarHeight={Platform.OS === 'android' ? androidTabBarHeight : undefined} />
    <FirebaseBookingNotifications />
  </View>
}

const styles = StyleSheet.create({ tabs: { flex: 1 } })
