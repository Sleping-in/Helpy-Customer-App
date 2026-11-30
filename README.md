# Helpy Customer App

The Expo and React Native customer app for Helpy on iOS and Android.

## Local development

Use Node.js 24 and the platform development tools for your device.

    npm ci
    cp .env.example .env
    npm run ios       # iOS simulator on macOS
    npm run android   # Android emulator or device

Set your local API and optional service configuration in .env. For native Firebase and Maps configuration, see .env.example. The app uses Expo Prebuild to generate native projects, and eas.json defines the store build profiles.

## Checks

    npm run lint
    npx tsc --noEmit

The license notice in LICENSE is from the Expo starter.
