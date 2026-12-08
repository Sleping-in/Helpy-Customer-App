import { randomUUID } from 'expo-crypto'
import type { AppLanguage } from './app-language'
import { DEFAULT_CHAT_DOCUMENT_LIMIT_KB, type ChatAttachment, type ChatAttachmentUpload } from './chat-attachment'
import { helpyApiUrl, request } from './helpy-api'

export const bookingChatNotification = 'booking_chat_message'

export type ChatMessage = {
  id: string
  clientId?: string
  fromId: string
  body: string
  type: 'text' | 'image' | 'file'
  sent: string
  read: string
  attachment?: ChatAttachment
  photoUrl?: string
  privatePhoto?: boolean
}

export type JobThread = {
  ownId: string
  peerName: string
  reference: string
  scheduledAt?: number
  service: string
  canSend: boolean
  hasHistory: boolean
  documentUploadLimitKb: number
  beforeId?: string
  messages: ChatMessage[]
}

type ChatRow = {
  id: string
  client_id?: string
  sender_id: number
  body: string
  sent: string
  read?: string
  photo?: boolean
  photo_url?: string | null
  document_name?: string | null
}

export type BookingChatStatus = {
  booking: { id: string; provider: string; reference: string; service: string; scheduledAt?: number }
  message: ChatMessage
}

function chatPath(bookingId: string) {
  return 'booking-chats/' + encodeURIComponent(bookingId)
}

function mapMessage(bookingId: string, row: ChatRow): ChatMessage {
  const messagePath = chatPath(bookingId) + '/messages/' + encodeURIComponent(row.id)
  const photoUrl = row.photo ? helpyApiUrl(messagePath + '/photo') : row.photo_url ?? undefined
  const attachment: ChatAttachment | undefined = row.document_name ? {
    uri: helpyApiUrl(messagePath + '/document'),
    name: row.document_name,
    mimeType: 'application/pdf',
    size: 0,
    kind: 'pdf',
  } : photoUrl ? { uri: photoUrl, name: 'Photo', mimeType: 'image/jpeg', size: 0, kind: 'image' } : undefined
  return {
    id: row.id,
    clientId: row.client_id,
    fromId: String(row.sender_id),
    body: row.document_name && row.body === row.document_name ? '' : row.body,
    type: attachment ? (attachment.kind === 'image' ? 'image' : 'file') : 'text',
    sent: row.sent,
    read: row.read ?? '',
    attachment,
    photoUrl,
    privatePhoto: Boolean(row.photo),
  }
}

export async function getChatMessages(bookingId: string, signal?: AbortSignal, beforeId?: string): Promise<JobThread> {
  const thread = await request<{
    own_id: number; peer_name: string | null; reference: string; service: string | null; scheduled_at: number | null
    can_send: boolean; has_legacy_history: boolean; before_id: number | null; messages: ChatRow[]
    document_upload_limit_kb?: number
  }>(chatPath(bookingId), { signal, query: beforeId ? { before_id: beforeId } : undefined })
  const documentLimit = thread.document_upload_limit_kb
  return {
    ownId: String(thread.own_id), peerName: thread.peer_name ?? '', reference: thread.reference,
    service: thread.service ?? '', scheduledAt: thread.scheduled_at ?? undefined,
    canSend: thread.can_send, hasHistory: thread.has_legacy_history,
    documentUploadLimitKb: documentLimit && Number.isFinite(documentLimit) && documentLimit > 0
      ? documentLimit : DEFAULT_CHAT_DOCUMENT_LIMIT_KB,
    beforeId: thread.before_id ? String(thread.before_id) : undefined,
    messages: thread.messages.map(message => mapMessage(bookingId, message)),
  }
}

export async function getPreviousChat(bookingId: string, signal?: AbortSignal) {
  const history = await request<{ messages: ChatRow[]; own_id: number }>(chatPath(bookingId) + '/history', { signal })
  return { ownId: String(history.own_id), messages: history.messages.map(message => mapMessage(bookingId, message)) }
}

export async function getBookingChatStatuses(signal: AbortSignal) {
  const rows: BookingChatStatus[] = []
  let page: number | null = 1
  while (page && !signal.aborted) {
    const inbox: {
      next_page: number | null
      threads: {
        booking_id: string; peer_name: string | null; reference: string; service: string | null
        scheduled_at: number | null; last_message: ChatRow
      }[]
    } = await request('booking-chats', { signal, query: { unread: 1, page } })
    for (const thread of inbox.threads) {
      rows.push({
        booking: {
          id: thread.booking_id, provider: thread.peer_name ?? '', reference: thread.reference,
          service: thread.service ?? '', scheduledAt: thread.scheduled_at ?? undefined,
        },
        message: mapMessage(thread.booking_id, thread.last_message),
      })
    }
    page = inbox.next_page
  }
  return rows
}

export function chatMessageKey(message: ChatMessage) {
  return message.fromId + '/' + (message.clientId ?? message.id)
}

const chatDateOptions = {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Qatar',
} satisfies Intl.DateTimeFormatOptions
const chatClock = {
  en: new Intl.DateTimeFormat('en-GB', chatDateOptions),
  ar: new Intl.DateTimeFormat('ar-QA', chatDateOptions),
}

export function chatMessageTime(sent: string | number | undefined, language: AppLanguage) {
  const timestamp = Number(sent)
  if (!(timestamp > 0) || Number.isNaN(new Date(timestamp).getTime())) return ''
  return chatClock[language].format(timestamp)
}

export function createChatMessage(ownId: string, body: string, attachment?: ChatAttachmentUpload): ChatMessage {
  const id = randomUUID()
  return {
    id, clientId: id, fromId: ownId, body,
    type: attachment ? (attachment.kind === 'image' ? 'image' : 'file') : 'text',
    attachment, photoUrl: attachment?.kind === 'image' ? attachment.uri : undefined,
    sent: String(Date.now()), read: '',
  }
}

export async function markChatMessagesRead(bookingId: string, throughId: string, signal: AbortSignal) {
  await request(chatPath(bookingId) + '/read', { signal, json: { through_id: throughId } })
}

export async function sendChatMessage(bookingId: string, message: ChatMessage, attachment?: ChatAttachmentUpload) {
  const data = { client_id: message.clientId ?? message.id, body: message.body }
  const saved = await request<ChatRow>(chatPath(bookingId) + '/messages', attachment
    ? {
        multipart: { ...data, [attachment.kind === 'image' ? 'image' : 'document']: attachment },
      }
    : { json: data })
  return mapMessage(bookingId, saved)
}
