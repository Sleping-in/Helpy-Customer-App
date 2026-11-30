import { requireOptionalNativeModule } from 'expo'
import { File } from 'expo-file-system'
import { Platform } from 'react-native'
import type { PhotoUpload } from './helpy-api'

const extensions: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp',
}
const maxBytes = 5 * 1024 * 1024
export const chatPhotoLimit = 'Choose a JPG, PNG, GIF, or WebP photo up to 5 MB.'

export async function chooseChatPhoto(): Promise<PhotoUpload | undefined> {
  if (Platform.OS !== 'web' && !requireOptionalNativeModule('ExponentImagePicker')) {
    const pick = await File.pickFileAsync({ mimeTypes: Object.keys(extensions) })
    return pick.canceled ? undefined : chatPhoto(pick.result.uri, pick.result, pick.result.name, pick.result.type)
  }

  const picker = await import('expo-image-picker')
  const pick = await picker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.8,
    preferredAssetRepresentationMode: picker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  })
  if (pick.canceled) return
  const asset = pick.assets[0]
  if (!asset) return
  const file = asset.file ?? new File(asset.uri)
  return chatPhoto(asset.uri, file, asset.fileName ?? asset.uri, asset.mimeType || file.type)
}

function chatPhoto(uri: string, file: Blob, filename: string, mime: string): PhotoUpload {
  const suffix = filename.split('.').pop()?.toLowerCase()
  const extension = extensions[mime.toLowerCase()] ?? (suffix === 'jpeg' ? 'jpg' : suffix)
  if (!uri || !extension || !Object.values(extensions).includes(extension) || !(file.size > 0 && file.size <= maxBytes)) {
    throw new Error(chatPhotoLimit)
  }
  return { uri, name: `photo.${extension}`, file }
}
