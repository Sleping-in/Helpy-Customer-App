import { File } from 'expo-file-system'
import { Platform } from 'react-native'
import type { FileUpload } from './helpy-api'

export type ChatAttachmentKind = 'image' | 'pdf' | 'archive' | 'audio' | 'video' | 'file'

export type ChatAttachment = {
  uri: string
  name: string
  mimeType: string
  size: number
  kind: ChatAttachmentKind
  file?: Blob
}

export type ChatAttachmentUpload = ChatAttachment & FileUpload

export const chatAttachmentLimit = 20 * 1024 * 1024
export const chatAttachmentLimitLabel = 'Choose a photo, PDF, ZIP, audio, or video up to 20 MB.'

const mimeByExtension: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  heic: 'image/heic', heif: 'image/heif',
  pdf: 'application/pdf',
  zip: 'application/zip',
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg',
}

const extensionByMime: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp',
  'image/heic': 'heic', 'image/heif': 'heif', 'application/pdf': 'pdf', 'application/zip': 'zip',
  'application/x-zip-compressed': 'zip', 'video/mp4': 'mp4', 'video/quicktime': 'mov',
  'video/x-m4v': 'm4v', 'video/webm': 'webm', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a',
  'audio/aac': 'aac', 'audio/wav': 'wav', 'audio/ogg': 'ogg',
}
const supportedMimeTypes = new Set(Object.values(mimeByExtension))
export const chatPickerTypes = [
  'image/*', 'application/pdf', 'application/zip', 'application/x-zip-compressed',
  'audio/*', 'video/*',
]

function extensionOf(name: string) {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

function safeName(name: string, extension: string) {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!cleaned) return `attachment.${extension}`
  const stem = cleaned.toLowerCase().endsWith(`.${extension}`) ? cleaned.slice(0, -(extension.length + 1)) : cleaned
  return `${(stem || 'attachment').slice(0, 100)}.${extension}`
}

function attachmentKind(mimeType: string): ChatAttachmentKind {
  if (mimeType.startsWith('image/')) return 'image'
  if (mimeType === 'application/pdf') return 'pdf'
  if (mimeType === 'application/zip' || mimeType === 'application/x-zip-compressed') return 'archive'
  if (mimeType.startsWith('audio/')) return 'audio'
  if (mimeType.startsWith('video/')) return 'video'
  return 'file'
}

function createAttachment(uri: string, name: string, size: number | undefined, file: Blob, reportedMime?: string): ChatAttachmentUpload {
  const extension = extensionOf(name) || extensionByMime[reportedMime?.toLowerCase() ?? ''] || ''
  const mimeType = mimeByExtension[extension] || (reportedMime?.toLowerCase().startsWith('image/') ? reportedMime.toLowerCase() : '')
  if (!mimeType || !supportedMimeTypes.has(mimeType)) throw new Error('file-type')
  if (!(size && size > 0 && size <= chatAttachmentLimit)) throw new Error('file-size')
  return {
    uri,
    name: safeName(name, extension),
    file,
    mimeType,
    size,
    kind: attachmentKind(mimeType),
  }
}

async function chooseWebFile(): Promise<ChatAttachmentUpload | undefined> {
  return new Promise<ChatAttachmentUpload | undefined>(resolve => {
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
      const uri = URL.createObjectURL(file)
      try {
        resolve(createAttachment(uri, file.name, file.size, file, file.type))
      } catch (error) {
        URL.revokeObjectURL(uri)
        resolve(Promise.reject(error))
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

export async function chooseChatAttachment(): Promise<ChatAttachmentUpload | undefined> {
  if (Platform.OS === 'web') return chooseWebFile()
  const pick = await File.pickFileAsync({ mimeTypes: chatPickerTypes })
  if (pick.canceled) return
  const file = pick.result
  return createAttachment(file.uri, file.name, file.size, file, file.type)
}

export function formatFileSize(size: number | undefined) {
  if (!size || size <= 0) return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`
  return `${(size / (1024 * 1024)).toFixed(size < 10 * 1024 * 1024 ? 1 : 0)} MB`
}
