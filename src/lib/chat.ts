import { randomUUID } from 'expo-crypto'
import type { AppLanguage } from './app-language'
import type { ChatAttachment, ChatAttachmentUpload } from './chat-attachment'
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
  attachment_url?: string | null
  attachment_name?: string | null
  attachment_mime_type?: string | null
  attachment_size?: number | null
  attachment_kind?: ChatAttachment['kind'] | null
}

export type BookingChatStatus = {
  booking: { id: string; provider: string; reference: string; service: string; scheduledAt?: number }
  message: ChatMessage
}

function chatPath(bookingId: string) {
  return 'booking-chats/' + encodeURIComponent(bookingId)
}

function mapMessage(bookingId: string, row: ChatRow): ChatMessage {
  const attachmentUrl = row.photo
    ? helpyApiUrl(chatPath(bookingId) + '/messages/' + encodeURIComponent(row.id) + '/photo')
    : row.attachment_url ?? row.photo_url ?? undefined
  const mimeType = row.attachment_mime_type ?? (row.photo || row.photo_url ? 'image/jpeg' : '')
  const kind = row.attachment_kind ?? (mimeType.startsWith('image/') ? 'image' : 'file')
  const attachment = attachmentUrl ? {
    uri: attachmentUrl,
    name: row.attachment_name || (kind === 'image' ? 'Photo' : 'Attachment'),
    mimeType,
    size: row.attachment_size ?? 0,
    kind,
  } satisfies ChatAttachment : undefined
  return {
    id: row.id,
    clientId: row.client_id,
    fromId: String(row.sender_id),
    body: row.body,
    type: attachment ? (kind === 'image' ? 'image' : 'file') : 'text',
    sent: row.sent,
    read: row.read ?? '',
    attachment,
    photoUrl: kind === 'image' ? attachmentUrl : undefined,
    privatePhoto: Boolean(row.photo),
  }
}

export async function getChatMessages(bookingId: string, signal?: AbortSignal, beforeId?: string): Promise<JobThread> {
  const thread = await request<{
    own_id: number; peer_name: string | null; reference: string; service: string | null; scheduled_at: number | null
    can_send: boolean; has_legacy_history: boolean; before_id: number | null; messages: ChatRow[]
  }>(chatPath(bookingId), { signal, query: beforeId ? { before_id: beforeId } : undefined })
  return {
    ownId: String(thread.own_id), peerName: thread.peer_name ?? '', reference: thread.reference,
    service: thread.service ?? '', scheduledAt: thread.scheduled_at ?? undefined,
    canSend: thread.can_send, hasHistory: thread.has_legacy_history,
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
        multipart: {
          ...data,
          attachment,
          attachment_name: attachment.name,
          attachment_mime_type: attachment.mimeType,
          attachment_size: attachment.size,
        },
      }
    : { json: data })
  return mapMessage(bookingId, saved)
}
