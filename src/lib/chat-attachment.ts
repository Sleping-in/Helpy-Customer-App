import { requireOptionalNativeModule } from 'expo'
import { File } from 'expo-file-system'
import { Platform } from 'react-native'
import type { FileUpload } from './helpy-api'

export type ChatAttachmentKind = 'image' | 'pdf'

export type ChatAttachment = {
  uri: string
  name: string
  mimeType: string
  size: number
  kind: ChatAttachmentKind
}

export type ChatAttachmentUpload = ChatAttachment & FileUpload

const MAX_PHOTO_BYTES = 5 * 1024 * 1024
export const DEFAULT_CHAT_DOCUMENT_LIMIT_KB = 10 * 1024

const mimeByExtension: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  pdf: 'application/pdf',
}

const extensionByMime: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp',
  'application/pdf': 'pdf',
}
const chatPickerTypes = Object.keys(extensionByMime)
const photoPickerTypes = chatPickerTypes.filter(type => type.startsWith('image/'))

function extensionOf(name: string) {
  return /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? ''
}

function safeName(name: string, extension: string) {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!cleaned) return `attachment.${extension}`
  const stem = cleaned.toLowerCase().endsWith(`.${extension}`) ? cleaned.slice(0, -(extension.length + 1)) : cleaned
  return `${(stem || 'attachment').slice(0, 100)}.${extension}`
}

export function makeChatAttachment(
  uri: string, name: string, file: Blob, documentLimitKb = DEFAULT_CHAT_DOCUMENT_LIMIT_KB, reportedMime = file.type,
): ChatAttachmentUpload {
  const reported = reportedMime.toLowerCase()
  const suffix = extensionOf(name)
  const mimeType = reported && reported !== 'application/octet-stream' ? reported : mimeByExtension[suffix]
  if (!mimeType || !Object.hasOwn(extensionByMime, mimeType)) throw new Error('file-type')
  const extension = mimeType === mimeByExtension[suffix] ? suffix : extensionByMime[mimeType]
  const kind = mimeType === 'application/pdf' ? 'pdf' : 'image'
  const limit = kind === 'pdf' ? documentLimitKb * 1024 : MAX_PHOTO_BYTES
  if (!(file.size > 0 && file.size <= limit)) throw new Error(kind === 'pdf' ? 'pdf-size' : 'photo-size')
  return {
    uri,
    name: safeName(suffix && suffix !== extension ? name.slice(0, -(suffix.length + 1)) : name, extension),
    file: file.type === mimeType ? file : file.slice(0, file.size, mimeType),
    mimeType,
    size: file.size,
    kind,
  }
}

function chooseWebFile(documentLimitKb: number): Promise<ChatAttachmentUpload | undefined> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = chatPickerTypes.join(',')
    input.style.display = 'none'
    const finish = () => input.remove()
    input.onchange = () => {
      const file = input.files?.[0]
      finish()
      if (!file) {
        resolve(undefined)
        return
      }
      try {
        const attachment = makeChatAttachment('', file.name, file, documentLimitKb)
        if (attachment.kind === 'image') attachment.uri = URL.createObjectURL(file)
        resolve(attachment)
      } catch (error) {
        reject(error)
      }
    }
    input.oncancel = () => {
      finish()
      resolve(undefined)
    }
    document.body.appendChild(input)
    input.click()
  })
}

export async function chooseChatAttachment(
  documentLimitKb = DEFAULT_CHAT_DOCUMENT_LIMIT_KB, source: 'photos' | 'files' = 'files',
): Promise<ChatAttachmentUpload | undefined> {
  if (Platform.OS === 'web') return chooseWebFile(documentLimitKb)
  if (source === 'photos' && requireOptionalNativeModule('ExponentImagePicker')) {
    const picker = await import('expo-image-picker')
    const pick = await picker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      preferredAssetRepresentationMode: picker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    })
    if (pick.canceled) return
    const asset = pick.assets[0]
    const file = new File(asset.uri)
    return makeChatAttachment(asset.uri, asset.fileName ?? file.name, file, documentLimitKb, file.type || asset.mimeType)
  }
  const pick = await File.pickFileAsync({ mimeTypes: source === 'photos' ? photoPickerTypes : chatPickerTypes })
  if (pick.canceled) return
  const file = pick.result
  return makeChatAttachment(file.uri, file.name, file, documentLimitKb)
}

export function formatFileSize(size: number | undefined) {
  if (!size || size <= 0) return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`
  return `${(size / (1024 * 1024)).toFixed(size < 10 * 1024 * 1024 ? 1 : 0)} MB`
}
