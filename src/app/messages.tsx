import { Ionicons } from '@expo/vector-icons'
import { Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator, Alert, AppState, Image, Keyboard, KeyboardAvoidingView, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ImageSourcePropType, type ImageStyle, type StyleProp,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { goBack, RoundButton } from '../components/booking/BookingUI'
import { useAppLanguage } from '../lib/app-language'
import { useBookingSession } from '../lib/booking'
import { useBookingChats } from '../lib/booking-chat'
import {
  chatMessageKey, chatMessageTime, createChatMessage, getChatMessages, getPreviousChat, markChatMessagesRead,
  sendChatMessage, type ChatMessage, type JobThread,
} from '../lib/chat'
import {
  DEFAULT_CHAT_DOCUMENT_LIMIT_KB, chooseChatAttachment, formatFileSize,
  type ChatAttachment, type ChatAttachmentUpload,
} from '../lib/chat-attachment'
import { openChatDocument } from '../lib/open-chat-document'
import { readAccessToken } from '../lib/session'
import { colors, radius, space, touch } from '../lib/theme'

export default function MessagesScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>()
  const revision = useBookingSession()
  return typeof bookingId === 'string' && /^[1-9]\d*$/.test(bookingId)
    ? <Conversation key={bookingId + '/' + revision} bookingId={bookingId} />
    : <Redirect href="/(tabs)/bookings" />
}

type Outgoing = { message: ChatMessage; attachment?: ChatAttachmentUpload; status: 'sending' | 'failed' | 'sent' }
type VisibleMessage = { message: ChatMessage; status?: Outgoing['status']; attachment?: ChatAttachmentUpload }

function Conversation({ bookingId }: { bookingId: string }) {
  const { t, direction, language, rtl } = useAppLanguage()
  const { markViewed, refresh: refreshUnread } = useBookingChats()
  const [thread, setThread] = useState<JobThread>()
  const [earlier, setEarlier] = useState<{ messages: ChatMessage[]; beforeId?: string }>()
  const [loadingEarlier, setLoadingEarlier] = useState(false)
  const [olderFailed, setOlderFailed] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [history, setHistory] = useState<{ messages: ChatMessage[]; ownId: string }>()
  const [historyFailed, setHistoryFailed] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [outgoing, setOutgoing] = useState<Outgoing[]>([])
  const [draft, setDraft] = useState('')
  const [attachment, setAttachment] = useState<ChatAttachmentUpload>()
  const [attachmentPickerError, setAttachmentPickerError] = useState('')
  const [choosingAttachment, setChoosingAttachment] = useState(false)
  const [attachmentError, setAttachmentError] = useState('')
  const [preview, setPreview] = useState<ChatMessage>()
  const list = useRef<ScrollView>(null)
  const atEnd = useRef(true)
  const sendPending = useRef(false)
  const readThrough = useRef(0)
  const recheck = useRef<() => void>(undefined)
  const attachmentUrls = useRef(new Set<string>())
  const mounted = useRef(true)

  const latest = thread?.messages ?? []
  const receivedKeys = new Set(latest.map(chatMessageKey))
  const visibleMessages: VisibleMessage[] = showHistory ? history?.messages.map(message => ({ message })) ?? [] : [
    ...(earlier?.messages ?? []).filter(message => !receivedKeys.has(chatMessageKey(message))).map(message => ({ message })),
    ...latest.map(message => ({ message })),
    ...outgoing.filter(item => !receivedKeys.has(chatMessageKey(item.message))),
  ].sort((a, b) => Number(a.message.sent) - Number(b.message.sent))
  const sending = outgoing.some(item => item.status === 'sending')
  const canSend = Boolean(thread?.canSend && !showHistory && !sending && !choosingAttachment && (attachment || draft.trim()))
  const beforeId = earlier ? earlier.beforeId : thread?.beforeId
  const documentLimitKb = thread?.documentUploadLimitKb ?? DEFAULT_CHAT_DOCUMENT_LIMIT_KB

  useEffect(() => {
    mounted.current = true
    const urls = attachmentUrls.current
    return () => {
      mounted.current = false
      urls.forEach(uri => URL.revokeObjectURL(uri))
      urls.clear()
    }
  }, [])

  useEffect(() => {
    const active = new Set([attachment?.uri, preview?.photoUrl, ...outgoing.map(item => item.attachment?.uri)])
    for (const uri of attachmentUrls.current) {
      if (active.has(uri)) continue
      URL.revokeObjectURL(uri)
      attachmentUrls.current.delete(uri)
    }
  }, [attachment, outgoing, preview])

  useFocusEffect(useCallback(() => {
    if (showHistory) return
    const controller = new AbortController()
    let loading = false
    let refreshAgain = false
    async function refresh() {
      if (controller.signal.aborted || AppState.currentState === 'background') return
      if (loading) {
        refreshAgain = true
        return
      }
      loading = true
      try {
        const next = await getChatMessages(bookingId, controller.signal)
        if (controller.signal.aborted) return
        setThread(next)
        const synced = new Set(next.messages.map(chatMessageKey))
        setOutgoing(current => current.filter(item => !synced.has(chatMessageKey(item.message))))
        setLoadFailed(false)
        const incoming = next.messages.findLast(message => message.fromId !== next.ownId && !message.read
          && Number(message.id) > readThrough.current)
        if (incoming) {
          try {
            await markChatMessagesRead(bookingId, incoming.id, controller.signal)
            if (controller.signal.aborted) return
            readThrough.current = Number(incoming.id)
            markViewed(bookingId, incoming.id)
            refreshUnread()
          } catch {
            // The next refresh retries the receipt and leaves the unread badge visible.
          }
        }
      } catch {
        if (!controller.signal.aborted) setLoadFailed(true)
      } finally {
        loading = false
        if (refreshAgain) {
          refreshAgain = false
          void refresh()
        }
      }
    }
    recheck.current = () => void refresh()
    void refresh()
    const interval = setInterval(() => void refresh(), 5000)
    const resume = AppState.addEventListener('change', state => { if (state === 'active') void refresh() })
    return () => {
      recheck.current = undefined
      clearInterval(interval)
      resume.remove()
      controller.abort()
    }
  }, [bookingId, markViewed, refreshUnread, showHistory]))

  async function loadEarlier() {
    if (!beforeId || loadingEarlier) return
    atEnd.current = false
    setLoadingEarlier(true)
    setOlderFailed(false)
    try {
      const next = await getChatMessages(bookingId, undefined, beforeId)
      setEarlier(previous => ({
        beforeId: next.beforeId, messages: [...next.messages, ...(previous?.messages ?? [])],
      }))
    } catch {
      setOlderFailed(true)
    } finally {
      setLoadingEarlier(false)
    }
  }

  async function openHistory() {
    if (historyLoading) return
    atEnd.current = true
    setShowHistory(true)
    setHistoryLoading(true)
    setHistoryFailed(false)
    try {
      setHistory(await getPreviousChat(bookingId))
    } catch {
      setHistoryFailed(true)
    } finally {
      setHistoryLoading(false)
    }
  }

  function writeOutgoing(item: Outgoing) {
    const id = chatMessageKey(item.message)
    setOutgoing(current => [...current.filter(row => chatMessageKey(row.message) !== id), item])
  }

  async function transmit(item: Outgoing) {
    if (!thread?.canSend || sendPending.current || showHistory) return
    sendPending.current = true
    const pending: Outgoing = { ...item, status: 'sending' }
    writeOutgoing(pending)
    try {
      const saved = await sendChatMessage(bookingId, pending.message, pending.attachment)
      writeOutgoing({ message: saved, status: 'sent' })
    } catch {
      writeOutgoing({ ...pending, status: 'failed' })
    } finally {
      sendPending.current = false
      recheck.current?.()
    }
  }

  function send() {
    if (!thread || !canSend || sendPending.current) return
    const message = createChatMessage(thread.ownId, attachment ? '' : draft.trim(), attachment)
    if (attachment) setAttachment(undefined)
    else setDraft('')
    setAttachmentPickerError('')
    atEnd.current = true
    void transmit({ message, attachment, status: 'sending' })
  }

  async function pickAttachment(source?: 'photos' | 'files') {
    setChoosingAttachment(true)
    setAttachmentPickerError('')
    Keyboard.dismiss()
    try {
      const selected = await chooseChatAttachment(documentLimitKb, source)
      if (!selected) return
      if (selected.uri.startsWith('blob:')) {
        if (!mounted.current) {
          URL.revokeObjectURL(selected.uri)
          return
        }
        attachmentUrls.current.add(selected.uri)
      }
      if (mounted.current) setAttachment(selected)
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : ''
      setAttachmentPickerError(reason === 'photo-size' ? 'Choose a JPG, PNG, GIF, or WebP photo up to 5 MB.'
        : reason === 'pdf-size' ? 'Choose a PDF up to {size} MB.'
        : reason === 'file-type' ? 'Choose a JPG, PNG, GIF, or WebP photo or a PDF.'
        : 'Couldn’t choose a file. Try again.')
    } finally {
      setChoosingAttachment(false)
    }
  }

  function addAttachment() {
    if (Platform.OS === 'web') {
      void pickAttachment()
      return
    }
    Keyboard.dismiss()
    Alert.alert(t('Add attachment'), undefined, [
      { text: t('Choose photo'), onPress: () => void pickAttachment('photos') },
      { text: t('Choose file'), onPress: () => void pickAttachment('files') },
      { text: t('Cancel'), style: 'cancel' },
    ], { cancelable: true })
  }

  function viewPhoto(message: ChatMessage) {
    Keyboard.dismiss()
    setPreview(message)
  }

  async function openAttachment(item: ChatAttachment) {
    if (item.kind !== 'pdf' || !/^https?:\/\//i.test(item.uri)) return
    setAttachmentError('')
    try {
      const token = await readAccessToken()
      if (!token) throw new Error('Session expired')
      await openChatDocument(item.uri, item.name, token)
    } catch {
      setAttachmentError('Couldn’t open this PDF.')
    }
  }

  const name = showHistory ? t('Previous messages') : thread?.peerName || t('Messages')
  const subtitle = showHistory ? t('Shared across past bookings') : thread
    ? [thread.reference, chatMessageTime(thread.scheduledAt, language), thread.service].filter(Boolean).join(' · ')
    : undefined
  const loading = showHistory ? historyLoading : !thread && !loadFailed
  return <SafeAreaView style={[styles.screen, { direction }]}>
    <StatusBar style="dark" />
    <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={styles.flex}>
      <MessagesHeader title={name} subtitle={subtitle} back={showHistory ? () => setShowHistory(false) : undefined} />
      {thread?.hasHistory && !showHistory
        ? <Pressable accessibilityRole="button" onPress={() => void openHistory()} style={styles.historyLink}>
            <Text style={styles.retryText}>{t('Previous messages')}</Text>
          </Pressable> : null}
      {loading ? <ActivityIndicator accessibilityLabel={t('Loading conversation')} style={styles.activity} color={colors.blue} />
        : <ScrollView ref={list} style={styles.flex} contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => { if (atEnd.current) list.current?.scrollToEnd({ animated: false }) }}
          onScroll={({ nativeEvent: event }) => {
            atEnd.current = event.contentSize.height - event.contentOffset.y - event.layoutMeasurement.height < 80
          }} scrollEventThrottle={48}>
          {!showHistory && loadFailed ? <EmptyState title={t('Couldn’t load the conversation')} action={t('Try again')}
            onPress={() => recheck.current?.()} /> : null}
          {showHistory && historyFailed ? <EmptyState title={t('Couldn’t load previous messages')} action={t('Try again')}
            onPress={() => void openHistory()} /> : null}
          {!showHistory && beforeId ? <Pressable disabled={loadingEarlier} accessibilityRole="button" style={styles.retry}
            onPress={() => void loadEarlier()}>
            <Text style={styles.retryText}>{t(loadingEarlier ? 'Loading conversation' : olderFailed ? 'Try again' : 'Load earlier messages')}</Text>
          </Pressable> : null}
          {visibleMessages.map(({ message, status, attachment }) => {
            const mine = message.fromId === (showHistory ? history?.ownId : thread?.ownId)
            const time = chatMessageTime(message.sent, language)
            return <View key={chatMessageKey(message)} style={[styles.messageRow, mine && styles.ownRow]}>
              <View style={[styles.message, mine ? styles.mine : styles.theirs]}>
                {message.attachment ? <MessageAttachment message={message} mine={mine} sending={status === 'sending'}
                  disabled={Boolean(attachment && !/^https?:\/\//i.test(attachment.uri))}
                  onPreview={() => viewPhoto(message)} onOpen={() => void openAttachment(message.attachment!)} /> : null}
                {message.body ? <Text selectable style={[styles.messageText, mine && styles.mineText]}>{message.body}</Text> : null}
              </View>
              <View style={styles.meta}>
                {time ? <Text style={styles.timestamp}>{time}</Text> : null}
                {mine && (!status || status === 'sent') && !showHistory
                  ? <Ionicons name={message.read ? 'checkmark-done' : 'checkmark'} color={colors.muted} size={14}
                    accessible accessibilityLabel={t(message.read ? 'Read' : 'Sent')} /> : null}
                {status === 'sending' ? <Text accessibilityLiveRegion="polite" style={styles.timestamp}>{t('Sending…')}</Text> : null}
                {status === 'failed' ? <Pressable accessibilityRole="button" disabled={sending} style={styles.retryMessage}
                  accessibilityLabel={t('Retry message')} onPress={() => void transmit({ message, attachment, status })}>
                  <Ionicons name="alert-circle-outline" color={styles.failed.color} size={15} accessible={false} />
                  <Text style={styles.failed}>{t('Try again')}</Text>
                </Pressable> : null}
              </View>
            </View>
          })}
          {thread && !visibleMessages.length && !(showHistory ? historyFailed : loadFailed)
            ? <EmptyState title={t(showHistory ? 'No previous messages' : 'Start a conversation')} /> : null}
        </ScrollView>}
      {thread && !showHistory && thread.canSend ? <View style={styles.composer}>
        {attachment ? <View style={styles.selection}>
          <AttachmentIcon kind={attachment.kind} previewUri={attachment.kind === 'image' ? attachment.uri : undefined} />
          <View style={styles.selectionCopy}>
            <Text numberOfLines={1} style={styles.photoLabel}>{attachment.name}</Text>
            <Text style={styles.attachmentMeta}>{t(attachment.kind === 'image' ? 'Photo' : 'PDF')} · {formatFileSize(attachment.size)}</Text>
          </View>
          <RoundButton icon="close" label={t('Remove attachment')} onPress={() => setAttachment(undefined)} />
        </View> : <>
          <RoundButton icon="attach" label={t('Add attachment')} onPress={addAttachment} disabled={choosingAttachment} />
          <TextInput accessibilityLabel={t('Message')} value={draft} onChangeText={setDraft} maxLength={2000}
            placeholder={t('Write a message…')} placeholderTextColor={colors.placeholder}
            style={[styles.input, rtl && styles.rtlInput]} multiline />
        </>}
        <Pressable accessibilityRole="button" accessibilityLabel={t(attachment ? 'Send attachment' : 'Send message')}
          accessibilityState={{ disabled: !canSend, busy: sending }} disabled={!canSend} onPress={send}
          style={({ pressed }) => [styles.send, (pressed || !canSend) && styles.pressed]}>
          {sending ? <ActivityIndicator size="small" color={colors.white} />
            : <Ionicons name="send" size={18} color={colors.white} style={rtl && styles.mirror} accessible={false} />}
        </Pressable>
      </View> : null}
      {thread && !showHistory && !thread.canSend ? <Text style={styles.error}>{t('This conversation is read only.')}</Text> : null}
      {attachmentPickerError ? <Text accessibilityRole="alert" style={styles.error}>{t(attachmentPickerError, {
        size: String(documentLimitKb / 1024),
      })}</Text> : null}
      {attachmentError ? <Text accessibilityRole="alert" style={styles.error}>{t(attachmentError)}</Text> : null}
    </KeyboardAvoidingView>
    <Modal visible={Boolean(preview)} presentationStyle="fullScreen" onRequestClose={() => setPreview(undefined)}>
      <SafeAreaView style={[styles.viewer, { direction }]} accessibilityViewIsModal>
        <StatusBar style="light" />
        <View style={styles.viewerBar}>
          <RoundButton icon="close" label={t('Close photo')} onPress={() => setPreview(undefined)} white />
        </View>
        {preview ? <MessagePhoto message={preview} style={styles.preview} label={t('Photo attachment')} /> : null}
      </SafeAreaView>
    </Modal>
  </SafeAreaView>
}

function AttachmentIcon({ kind, previewUri }: { kind: ChatAttachment['kind']; previewUri?: string }) {
  const [failedUri, setFailedUri] = useState<string>()
  if (previewUri && previewUri !== failedUri) return <Image source={{ uri: previewUri }} style={styles.thumbnail}
    accessibilityElementsHidden onError={() => setFailedUri(previewUri)} />
  const icon = kind === 'pdf' ? 'document-text-outline' : 'image-outline'
  return <View style={styles.fileIcon}><Ionicons name={icon} size={20} color={colors.blue} accessible={false} /></View>
}

function MessageAttachment({
  message, mine, disabled, sending, onPreview, onOpen,
}: {
  message: ChatMessage
  mine: boolean
  disabled: boolean
  sending: boolean
  onPreview: () => void
  onOpen: () => void
}) {
  const { t } = useAppLanguage()
  const item = message.attachment
  if (!item) return null
  if (item.kind === 'image') {
    return <Pressable accessibilityRole="button" accessibilityLabel={t('View photo')} onPress={onPreview}>
      <MessagePhoto message={message} style={styles.attachment} />
    </Pressable>
  }
  const size = formatFileSize(item.size)
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Open {file}', { file: item.name })}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onOpen}
    style={({ pressed }) => [styles.fileAttachment, mine && styles.fileAttachmentMine, pressed && styles.pressed]}>
    <AttachmentIcon kind={item.kind} />
    <View style={styles.fileCopy}>
      <Text numberOfLines={2} style={styles.fileName}>{item.name}</Text>
      <Text style={styles.attachmentMeta}>{t('PDF')}{size ? ' · ' + size : ''}</Text>
    </View>
    {sending ? <ActivityIndicator size="small" color={colors.blue} />
      : !disabled && <Ionicons name="open-outline" size={18} color={colors.blue} accessible={false} />}
  </Pressable>
}

function MessagePhoto({ message, style, label }: { message: ChatMessage; style: StyleProp<ImageStyle>; label?: string }) {
  const { t } = useAppLanguage()
  const uri = message.photoUrl
  const restricted = message.privatePhoto
  const [loaded, setLoaded] = useState<{ uri: string; source?: ImageSourcePropType }>()
  useEffect(() => {
    if (!restricted || !uri) return
    const controller = new AbortController()
    let blobUrl: string | undefined
    async function load() {
      try {
        const token = await readAccessToken()
        if (!token || !uri || controller.signal.aborted) return
        const headers = { Authorization: 'Bearer ' + token }
        if (Platform.OS === 'web') {
          const response = await fetch(uri, { headers, signal: controller.signal, cache: 'no-store' })
          if (!response.ok) throw new Error('Photo unavailable')
          const blob = await response.blob()
          if (controller.signal.aborted) return
          blobUrl = URL.createObjectURL(blob)
          setLoaded({ uri, source: { uri: blobUrl } })
        } else {
          setLoaded({ uri, source: { uri, headers, cache: 'reload' } })
        }
      } catch {
        if (!controller.signal.aborted && uri) setLoaded({ uri })
      }
    }
    void load()
    return () => {
      controller.abort()
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [restricted, uri])

  const source = restricted ? (loaded?.uri === uri ? loaded?.source : undefined) : { uri }
  if (source) return <Image source={source} style={style} resizeMode="contain" accessibilityLabel={label} accessible={Boolean(label)} />
  return <View style={styles.photoPlaceholder}>{loaded?.uri === uri
    ? <Text style={styles.timestamp}>{t('Photo unavailable')}</Text>
    : <ActivityIndicator color={colors.blue} accessibilityLabel={t('Loading photo')} />}</View>
}

function MessagesHeader({ title, subtitle, back = goBack }: { title: string; subtitle?: string; back?: () => void }) {
  const { t, rtl } = useAppLanguage()
  return <View style={styles.header}>
    <RoundButton icon={rtl ? 'arrow-forward' : 'arrow-back'} label={t('Go back')} onPress={back} />
    <View style={styles.headerCopy}>
      <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>{title}</Text>
      {subtitle ? <Text numberOfLines={2} style={styles.secondary}>{subtitle}</Text> : null}
    </View>
  </View>
}

function EmptyState({ title, action, onPress }: { title: string; action?: string; onPress?: () => void }) {
  return <View style={styles.empty}>
    <Ionicons name="chatbubble-outline" size={29} color={colors.blue} accessible={false} />
    <Text style={styles.emptyTitle}>{title}</Text>
    {action ? <Pressable accessibilityRole="button" onPress={onPress} style={styles.retry}>
      <Text style={styles.retryText}>{action}</Text>
    </Pressable> : null}
  </View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  flex: { flex: 1 },
  header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space.md,
    paddingHorizontal: space.lg, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider },
  headerCopy: { flex: 1, minWidth: 0, gap: 3 },
  historyLink: { alignSelf: 'flex-end', paddingHorizontal: space.lg, paddingVertical: space.sm, minHeight: touch.min },
  photoPlaceholder: { minWidth: 140, minHeight: 100, justifyContent: 'center', alignItems: 'center' },
  title: { color: colors.ink, fontSize: 21, fontWeight: '800' },
  secondary: { color: colors.muted, fontSize: 13 },
  activity: { flex: 1, justifyContent: 'center' },
  empty: { paddingVertical: space.xxxl, gap: space.sm, alignItems: 'center' },
  emptyTitle: { color: colors.ink, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  retry: { minHeight: touch.min, justifyContent: 'center' },
  retryText: { color: colors.blue, fontSize: 14, fontWeight: '700' },
  thread: { flexGrow: 1, justifyContent: 'flex-end', gap: space.md, padding: space.lg },
  messageRow: { alignSelf: 'flex-start', alignItems: 'flex-start', maxWidth: '84%', gap: 3 },
  ownRow: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  message: { maxWidth: '100%', paddingHorizontal: space.md, paddingVertical: 10, borderRadius: radius.lg },
  mine: { backgroundColor: colors.blue, borderBottomEndRadius: radius.xs },
  theirs: { backgroundColor: colors.imageFallback, borderBottomStartRadius: radius.xs },
  messageText: { color: colors.ink, fontSize: 15, lineHeight: 20 },
  mineText: { color: colors.white },
  attachment: { width: 180, maxWidth: '100%', height: 160, borderRadius: radius.sm },
  fileAttachment: { width: 238, maxWidth: '100%', minHeight: 68, flexDirection: 'row', alignItems: 'center',
    gap: space.sm, backgroundColor: colors.white, borderRadius: radius.md, padding: space.sm },
  fileAttachmentMine: { backgroundColor: colors.white },
  fileCopy: { flex: 1, minWidth: 0, gap: 3 },
  fileName: { color: colors.ink, fontSize: 13, fontWeight: '700', lineHeight: 18 },
  attachmentMeta: { color: colors.muted, fontSize: 11 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.xs },
  timestamp: { color: colors.muted, fontSize: 11 },
  retryMessage: { flexDirection: 'row', gap: 4, alignItems: 'center', minHeight: touch.min },
  failed: { color: '#a22d42', fontSize: 13, fontWeight: '700' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, padding: space.md,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider },
  input: { flex: 1, minHeight: touch.min, maxHeight: 116, paddingHorizontal: space.md,
    paddingVertical: space.sm, backgroundColor: colors.imageFallback, borderRadius: radius.md, color: colors.ink, fontSize: 15 },
  rtlInput: { textAlign: 'right', writingDirection: 'rtl' },
  mirror: { transform: [{ scaleX: -1 }] },
  selection: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm,
    borderRadius: radius.md, backgroundColor: colors.imageFallback, paddingHorizontal: space.sm, paddingVertical: space.xs },
  selectionCopy: { flex: 1, minWidth: 0, gap: 2 },
  thumbnail: { width: 38, height: 38, borderRadius: radius.sm },
  fileIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.sm, backgroundColor: colors.white },
  photoLabel: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  send: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.blue, borderRadius: radius.circle },
  viewer: { flex: 1, backgroundColor: colors.ink },
  viewerBar: { alignItems: 'flex-end', padding: space.md },
  preview: { flex: 1, width: '100%' },
  error: { color: '#a22d42', backgroundColor: '#fff1f3', textAlign: 'center', padding: space.sm },
  pressed: { opacity: 0.55 },
})
