const { existsSync, readFileSync } = require('node:fs')
const { copyFile, mkdir } = require('node:fs/promises')
const { resolve } = require('node:path')
const plist = require('@expo/plist').default
const { withDangerousMod, withXcodeProject } = require('expo/config-plugins')

const notificationIcon = './assets/helpy/booking/activity-logo.png'
const storeIosBundleId = 'com.pass.helpyUser'
const storeFirebaseFilename = 'GoogleService-Info.production.plist'
const storeAndroidPackage = 'com.pass.helpy_user'
const iosDsymBuildPhase = 'Copy prebuilt iOS dSYMs'

function withIosDsymBuildPhase(config) {
  return withXcodeProject(config, config => {
    const project = config.modResults
    const phases = project.hash.project.objects.PBXShellScriptBuildPhase ?? {}
    const exists = Object.values(phases).some(
      phase => phase && phase.name?.includes(iosDsymBuildPhase),
    )
    if (!exists) {
      project.addBuildPhase(
        [],
        'PBXShellScriptBuildPhase',
        iosDsymBuildPhase,
        project.getFirstTarget().uuid,
        {
          shellPath: '/bin/bash',
          shellScript: '"$SRCROOT/../scripts/copy-prebuilt-ios-dsyms.sh"\n',
          alwaysOutOfDate: true,
        },
      )
    }
    return config
  })
}

function withAndroidNotificationIcon(config) {
  return withDangerousMod(config, ['android', async mod => {
    const drawables = resolve(mod.modRequest.platformProjectRoot, 'app/src/main/res/drawable')
    await mkdir(drawables, { recursive: true })
    await copyFile(resolve(mod.modRequest.projectRoot, notificationIcon), resolve(drawables, 'notification_icon.png'))
    return mod
  }])
}

function firebaseConfig(environmentPath, filename) {
  const path = resolve(__dirname, environmentPath || `.firebase/${filename}`)
  if (existsSync(path)) return path
  if (environmentPath) throw new Error(`Could not find the Firebase configuration file ${filename}.`)
}

function withStoreIosFirebase(config) {
  return withDangerousMod(config, ['ios', mod => {
    const path = mod.ios.googleServicesFile
    if (!path) {
      throw new Error(`Provide .firebase/${storeFirebaseFilename} or HELPY_FIREBASE_IOS_CONFIG for the iOS App Store build.`)
    }
    const firebase = plist.parse(readFileSync(path, 'utf8'))
    if (firebase.BUNDLE_ID !== storeIosBundleId || firebase.PROJECT_ID !== 'helpy-61026') {
      throw new Error(`The iOS App Store build requires the helpy-61026 Firebase plist for ${storeIosBundleId}.`)
    }
    return mod
  }])
}

function withStoreAndroidFirebase(config) {
  return withDangerousMod(config, ['android', mod => {
    const path = mod.android.googleServicesFile
    if (!path) {
      throw new Error('Provide .firebase/google-services.json or HELPY_FIREBASE_ANDROID_CONFIG for the Google Play build.')
    }
    const firebase = JSON.parse(readFileSync(path, 'utf8'))
    const hasStoreClient = firebase.client?.some(
      client => client.client_info?.android_client_info?.package_name === storeAndroidPackage,
    )
    if (firebase.project_info?.project_id !== 'helpy-61026' || !hasStoreClient) {
      throw new Error(`The Google Play build requires a helpy-61026 Firebase config for ${storeAndroidPackage}.`)
    }
    return mod
  }])
}

module.exports = ({ config }) => {
  const localBookingPayments = process.env.EXPO_PUBLIC_HELPY_LOCAL_BOOKINGS === '1'
  const androidGoogleMapsApiKey = process.env.HELPY_ANDROID_MAPS_API_KEY?.trim()
  const storeIos = process.env.HELPY_IOS_APP_STORE === '1'
  const storeAndroid = process.env.HELPY_ANDROID_PLAY_STORE === '1'
  const storeAndroidVersionCode = Number(process.env.HELPY_ANDROID_VERSION_CODE ?? config.android?.versionCode)
  if (storeAndroid && (!Number.isInteger(storeAndroidVersionCode) || storeAndroidVersionCode < 1 || storeAndroidVersionCode > 2_100_000_000)) {
    throw new Error('Set HELPY_ANDROID_VERSION_CODE to an integer higher than the latest version code in Play Console.')
  }
  const iosFirebase = firebaseConfig(
    process.env.HELPY_FIREBASE_IOS_CONFIG,
    storeIos ? storeFirebaseFilename : 'GoogleService-Info.plist',
  )
  const androidFirebase = firebaseConfig(process.env.HELPY_FIREBASE_ANDROID_CONFIG, 'google-services.json')
  const googleIosClient = process.env.EXPO_PUBLIC_HELPY_GOOGLE_IOS_CLIENT_ID?.trim()
    || (iosFirebase ? plist.parse(readFileSync(iosFirebase, 'utf8')).CLIENT_ID : undefined)
  const googleIosScheme = googleIosClient
    ? googleIosClient.split('.').reverse().join('.')
    : undefined

  return {
    ...config,
    ios: {
      ...config.ios,
      ...(storeIos && { bundleIdentifier: storeIosBundleId, appleTeamId: 'M3YSHY869Z' }),
      ...(iosFirebase && { googleServicesFile: iosFirebase }),
    },
    android: {
      ...config.android,
      ...(storeAndroid && { package: storeAndroidPackage, versionCode: storeAndroidVersionCode }),
      ...(androidFirebase && { googleServicesFile: androidFirebase }),
    },
    extra: { ...config.extra, localBookingPayments, androidMapsEnabled: Boolean(androidGoogleMapsApiKey) },
    plugins: [
      ...(config.plugins ?? []),
      'checkout-react-native',
      ...(androidGoogleMapsApiKey ? [['react-native-maps', { androidGoogleMapsApiKey }]] : []),
      ...(googleIosScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme: googleIosScheme }]] : []),
      ...(iosFirebase || androidFirebase ? [
        // Firebase 12 through CocoaPods uses the App Check version supported by Google Sign-In.
        ['@react-native-firebase/app', { ios: { disableSPM: true } }],
        ['@react-native-firebase/analytics', { ios: { withoutAdIdSupport: true } }],
        ['@react-native-firebase/messaging', androidFirebase ? { android: { notificationIcon } } : {}],
        '@react-native-firebase/crashlytics',
      ] : []),
      ...(storeIos ? [withStoreIosFirebase] : []),
      ...(storeAndroid ? [withStoreAndroidFirebase] : []),
      ...(androidFirebase ? [withAndroidNotificationIcon] : []),
      withIosDsymBuildPhase,
      ['expo-build-properties', {
        // Gesture Handler and Worklets both package the same native library.
        android: { packagingOptions: { pickFirst: ['**/libworklets.so'] } },
        ...(iosFirebase ? { ios: { useFrameworks: 'static' } } : {}),
      }],
    ],
  }
}
