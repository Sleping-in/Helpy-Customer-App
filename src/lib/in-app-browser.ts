import { requireOptionalNativeModule } from 'expo'

export async function loadInAppBrowser() {
  // A JavaScript update can reach a build that predates the native browser.
  if (requireOptionalNativeModule('ExpoWebBrowser')) return import('expo-web-browser')
}
