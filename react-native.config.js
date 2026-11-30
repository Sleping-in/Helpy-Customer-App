const configureApp = require('./app.config')

const { ios, android } = configureApp({ config: {} })
const platforms = {}
if (!ios.googleServicesFile) platforms.ios = null
if (!android.googleServicesFile) platforms.android = null

module.exports = {
  dependencies: Object.fromEntries([
    '@react-native-firebase/app',
    '@react-native-firebase/analytics',
    '@react-native-firebase/crashlytics',
    '@react-native-firebase/messaging',
  ].map(name => [name, { platforms }])),
}
