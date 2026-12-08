const { existsSync, readFileSync } = require('node:fs')
const { copyFile, mkdir } = require('node:fs/promises')
const { resolve } = require('node:path')
const plist = require('@expo/plist').default
const { withAppBuildGradle, withDangerousMod, withXcodeProject } = require('expo/config-plugins')

const notificationIcon = './assets/helpy/booking/activity-logo.png'
const storeIosBundleId = 'com.pass.helpyUser'
const storeFirebaseFilename = 'GoogleService-Info.production.plist'
const storeAndroidPackage = 'com.pass.helpy_user'
const iosDsymBuildPhase = 'Copy prebuilt iOS dSYMs'
const androidSigningMarker = 'HELPY_ANDROID_RELEASE_SIGNING'

function withHelpyAndroidSigning(config) {
  return withAppBuildGradle(config, config => {
    const gradle = config.modResults
    if (gradle.language !== 'groovy') {
      throw new Error('Helpy Android release signing requires the Groovy app build config.')
    }
    if (gradle.contents.includes(androidSigningMarker)) return config

    const projectRootLine = "def projectRoot = rootDir.getAbsoluteFile().getParentFile().getAbsolutePath()\n"
    const signingSetup = `${projectRootLine}
// ${androidSigningMarker}
def helpySigningPropertiesFile = new File(
    System.getenv("HELPY_ANDROID_SIGNING_PROPERTIES")
        ?: rootProject.file("../../keys/helpy_user_key.properties").absolutePath
)
def helpyUploadKeystoreFile = new File(
    System.getenv("HELPY_ANDROID_KEYSTORE_FILE")
        ?: rootProject.file("../../keys/helpy_user_new-upload-key.jks").absolutePath
)
def helpySigningProperties = new Properties()
if (helpySigningPropertiesFile.exists()) {
    helpySigningPropertiesFile.withInputStream { helpySigningProperties.load(it) }
}
def helpyStorePassword = System.getenv("HELPY_ANDROID_STORE_PASSWORD") ?: helpySigningProperties.getProperty("storePassword")
def helpyKeyAlias = System.getenv("HELPY_ANDROID_KEY_ALIAS") ?: helpySigningProperties.getProperty("keyAlias")
def helpyKeyPassword = System.getenv("HELPY_ANDROID_KEY_PASSWORD") ?: helpySigningProperties.getProperty("keyPassword")
`
    if (!gradle.contents.includes(projectRootLine)) {
      throw new Error('Could not add Helpy Android release signing: projectRoot declaration missing.')
    }
    gradle.contents = gradle.contents.replace(projectRootLine, signingSetup)

    const debugSigning = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
`
    const releaseSigning = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
        release {
            storeFile helpyUploadKeystoreFile
            storeType 'JKS'
            storePassword helpyStorePassword
            keyAlias helpyKeyAlias
            keyPassword helpyKeyPassword
        }
    }
`
    if (!gradle.contents.includes(debugSigning)) {
      throw new Error('Could not add Helpy Android release signing: signingConfigs block missing.')
    }
    gradle.contents = gradle.contents.replace(debugSigning, releaseSigning)

    const debugReleaseSigning = `        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
`
    const storeReleaseSigning = `        release {
            signingConfig signingConfigs.release
`
    if (!gradle.contents.includes(debugReleaseSigning)) {
      throw new Error('Could not add Helpy Android release signing: release build type missing.')
    }
    gradle.contents = gradle.contents.replace(debugReleaseSigning, storeReleaseSigning)
    return config
  })
}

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
      ...(iosFirebase && {
        googleServicesFile: iosFirebase,
        infoPlist: {
          ...config.ios?.infoPlist,
          UIBackgroundModes: [...new Set([...(config.ios?.infoPlist?.UIBackgroundModes ?? []), 'remote-notification'])],
        },
      }),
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
      withHelpyAndroidSigning,
      withIosDsymBuildPhase,
      ['expo-build-properties', {
        // Gesture Handler and Worklets both package the same native library.
        android: { packagingOptions: { pickFirst: ['**/libworklets.so'] } },
        ...(iosFirebase ? { ios: { useFrameworks: 'static' } } : {}),
      }],
    ],
  }
}
