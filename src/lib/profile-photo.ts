import { requireOptionalNativeModule } from 'expo'
import { File } from 'expo-file-system'
import { Platform } from 'react-native'
import type { PhotoUpload } from './helpy-api'

const MAX_PHOTO_BYTES = 2 * 1024 * 1024

export async function chooseProfilePhoto(): Promise<PhotoUpload | undefined> {
  if (Platform.OS !== 'web' && !requireOptionalNativeModule('ExponentImagePicker')) {
    const pick = await File.pickFileAsync({ mimeTypes: ['image/jpeg', 'image/png'] })
    if (pick.canceled) return
    const file = pick.result
    return makePhoto(file.uri, file, file.name, file.type || '')
  }
  const picker = await import('expo-image-picker')
  const pick = await picker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.65,
    preferredAssetRepresentationMode: picker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  })
  if (pick.canceled) return
  const asset = pick.assets[0]
  if (!asset) return
  const file = asset.file ?? new File(asset.uri)
  return makePhoto(asset.uri, file, asset.fileName ?? '', file.type || asset.mimeType || '')
}

function makePhoto(uri: string, file: Blob, filename: string, mime: string): PhotoUpload {
  const incoming = mime.toLowerCase()
  const extension = (filename || uri).split('.').pop()?.toLowerCase()
  const type = incoming && incoming !== 'application/octet-stream' ? incoming
    : extension === 'png' ? 'image/png' : extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : ''
  if (!uri || !Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_PHOTO_BYTES ||
      (type !== 'image/jpeg' && type !== 'image/png')) {
    throw new Error('Choose a JPG or PNG photo under 2 MB.')
  }
  return { uri, name: type === 'image/png' ? 'profile.png' : 'profile.jpg', file }
}
