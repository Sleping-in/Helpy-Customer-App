import { Platform } from 'react-native'

export async function openChatDocument(uri: string, name: string, token: string) {
  const cleaned = name.replace(/[<>:"/\\|?*]|\p{Cc}/gu, '_').replace(/^\.+/, '').trim()
  const filename = (cleaned.replace(/\.pdf$/i, '').slice(0, 100) || 'attachment') + '.pdf'
  const headers = { Authorization: 'Bearer ' + token }
  if (Platform.OS === 'web') {
    const response = await fetch(uri, { headers, cache: 'no-store', signal: AbortSignal.timeout(30_000) })
    if (!response.ok) throw new Error('Couldn’t open this PDF.')
    const object = URL.createObjectURL(await response.blob())
    const link = document.createElement('a')
    link.href = object
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(object), 1000)
    return
  }

  const sharing = await import('expo-sharing')
  if (!await sharing.isAvailableAsync()) throw new Error('Couldn’t open this PDF.')
  const { Directory, File, Paths } = await import('expo-file-system')
  const folder = new Directory(Paths.cache, 'booking-documents', Date.now().toString(36) + Math.random().toString(36).slice(2))
  folder.create({ intermediates: true })
  let handedOff = false
  try {
    const file = await File.downloadFileAsync(uri, new File(folder, filename), { headers })
    await sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: filename })
    handedOff = true
  } finally {
    // Android can hand the cached file to another app before that app has opened it.
    if ((!handedOff || Platform.OS === 'ios') && folder.exists) folder.delete()
  }
}
