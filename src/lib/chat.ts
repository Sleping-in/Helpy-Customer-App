import { randomUUID } from 'expo-crypto'
import type { AppLanguage } from './app-language'
import { helpyApiUrl, request, type PhotoUpload } from './helpy-api'

export const bookingChatNotification = 'booking_chat_message'

export type ChatMessage = {
  id: string
  clientId?: string
  fromId: string
  body: string
  type: 'text' | 'image'
  sent: string
  read: string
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
}

export type BookingChatStatus = {
  booking: { id: string; provider: string; reference: string; service: string; scheduledAt?: number }
  message: ChatMessage
}

function chatPath(bookingId: string) {
  return 'booking-chats/' + encodeURIComponent(bookingId)
}

function mapMessage(bookingId: string, row: ChatRow): ChatMessage {
  return {
    id: row.id,
    clientId: row.client_id,
    fromId: String(row.sender_id),
    body: row.body,
    type: row.photo || row.photo_url ? 'image' : 'text',
    sent: row.sent,
    read: row.read ?? '',
    photoUrl: row.photo ? helpyApiUrl(chatPath(bookingId) + '/messages/' + encodeURIComponent(row.id) + '/photo') : row.photo_url ?? undefined,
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

export function createChatMessage(ownId: string, body: string, photo?: PhotoUpload): ChatMessage {
  const id = randomUUID()
  return {
    id, clientId: id, fromId: ownId, body, type: photo ? 'image' : 'text', photoUrl: photo?.uri,
    sent: String(Date.now()), read: '',
  }
}

export async function markChatMessagesRead(bookingId: string, throughId: string, signal: AbortSignal) {
  await request(chatPath(bookingId) + '/read', { signal, json: { through_id: throughId } })
}

export async function sendChatMessage(bookingId: string, message: ChatMessage, photo?: PhotoUpload) {
  const data = { client_id: message.clientId ?? message.id, body: message.body }
  const saved = await request<ChatRow>(chatPath(bookingId) + '/messages', photo
    ? { multipart: { ...data, image: photo } } : { json: data })
  return mapMessage(bookingId, saved)
}
