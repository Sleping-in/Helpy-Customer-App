import { Ionicons } from '@expo/vector-icons'
import { router, useIsFocused } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { AppState, FlatList, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AccountLoading, AccountNotice } from '../components/account/AccountUI'
import { goBack, RoundButton } from '../components/booking/BookingUI'
import { useAppLanguage } from '../lib/app-language'
import { bookingNumber, money, useBookingSession } from '../lib/booking'
import { giveawayCountdown, loadGiveaway, type GiveawayCampaign } from '../lib/giveaway'
import { HelpyApiError } from '../lib/helpy-api'
import { colors, radius, space } from '../lib/theme'
import { useAccountData } from '../lib/use-account-data'

const helper = require('../../assets/helpy/giveaway/helper.png')
const avatarColors = ['#eae3ff', '#dcf3e8', '#ffead9', '#dceffd', '#fce5ea']

export default function GiveawayScreen() {
  const session = useBookingSession()
  return <Leaderboard key={session} />
}

function Leaderboard() {
  const { t, direction, rtl } = useAppLanguage()
  const { top, bottom } = useSafeAreaInsets()
  const focused = useIsFocused()
  const { data, error, loading, refreshing, load } = useAccountData(loadGiveaway)
  const signIn = error instanceof HelpyApiError && error.status === 401
  const showFooter = data && (data.me.rank == null || !data.leaders.some(row => row.is_you))
  const ready = data && !error

  useEffect(() => {
    if (!focused) return
    const resume = AppState.addEventListener('change', next => { if (next === 'active') void load(true) })
    return () => resume.remove()
  }, [focused, load])

  return (
    <View style={[styles.screen, { direction }]}>
      {focused ? <StatusBar style="dark" /> : null}
      <View style={[styles.top, { paddingTop: top + space.sm }]}>
        <RoundButton icon={rtl ? 'arrow-forward' : 'arrow-back'} label={t('Go back')} onPress={goBack} white />
      </View>
      {ready ? (
        <>
          <FlatList
            data={data.leaders}
            keyExtractor={row => String(row.rank)}
            renderItem={({ item }) => <RankRow rank={item.rank} entries={item.entries} name={item.display_name} isYou={item.is_you} />}
            ListHeaderComponent={
              <>
                <GiveawayHero campaign={data.campaign} receivedAt={data.receivedAt} />
                <Text accessibilityRole="header" style={styles.listTitle}>{t('Top 100')}</Text>
              </>
            }
            ListEmptyComponent={<AccountNotice icon="ticket-outline" title={t('No entries yet')} />}
            contentContainerStyle={{ paddingBottom: showFooter ? space.sm : bottom + space.lg }}
            refreshing={refreshing}
            onRefresh={() => void load(true)}
          />
          {showFooter ? (
            <View style={[styles.footer, { paddingBottom: bottom + space.sm }]}>
              <RankRow rank={data.me.rank} entries={data.me.entries} name={null} isYou footer />
            </View>
          ) : null}
        </>
      ) : (
        <>
          <GiveawayHero />
          {error ? (
            <AccountNotice
              icon={signIn ? 'person-outline' : 'cloud-offline-outline'}
              title={t(signIn ? 'Sign in to see your entries' : 'Couldn’t load the leaderboard')}
              action={t(signIn ? 'Sign in' : 'Try again')}
              onPress={() => signIn ? router.push('/sign-in') : void load()}
            />
          ) : loading ? <AccountLoading /> : null}
        </>
      )}
    </View>
  )
}

function GiveawayHero({ campaign, receivedAt }: { campaign?: GiveawayCampaign; receivedAt?: number }) {
  const { t, language, rtl } = useAppLanguage()
  const { width, fontScale } = useWindowDimensions()
  const artSize = Math.min(158, Math.max(84, width * 0.36 / fontScale))
  const locale = language === 'ar' ? 'ar-QA' : 'en-GB'
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' })
  const start = campaign ? new Date(campaign.start_date + 'T00:00:00Z') : undefined
  const end = campaign ? new Date(campaign.end_date + 'T00:00:00Z') : undefined
  const dateRange = start && end ? date.formatRange?.(start, end) ?? `${date.format(start)} – ${date.format(end)}` : ''

  return (
    <View style={styles.hero}>
      <View style={styles.heroRow}>
        <View style={styles.heroCopy}>
          <Text accessibilityRole="header" style={[styles.title, rtl && styles.rtlText]}>{t('Helpy Giveaway')}</Text>
          {campaign ? (
            <>
              <View style={styles.dateChip}><Text style={styles.dateText}>{dateRange}</Text></View>
              <Text style={[styles.rule, rtl && styles.rtlText]}>{t('Every {amount} earns 1 entry', {
                amount: money(campaign.entry_cost_minor / 100, language),
              })}</Text>
            </>
          ) : null}
        </View>
        <Image source={helper} resizeMode="contain" style={{ width: artSize, height: artSize }} accessible={false} />
      </View>
      {campaign && receivedAt != null ? <Countdown campaign={campaign} receivedAt={receivedAt} /> : null}
    </View>
  )
}

function Countdown({ campaign, receivedAt }: { campaign: GiveawayCampaign; receivedAt: number }) {
  const { t, language } = useAppLanguage()
  const [tick, setTick] = useState(Date.now)
  const now = Date.parse(campaign.server_time) + Math.max(0, tick - receivedAt)
  const countdown = giveawayCountdown(campaign, now)
  const running = Boolean(countdown)

  useEffect(() => {
    if (!running) return
    const interval = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [running])

  const seconds = countdown ? Math.max(0, Math.ceil((countdown.at - now) / 1000)) : 0
  const days = Math.floor(seconds / 86400)
  const time = [
    Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ].map(value => String(value).padStart(2, '0')).join(':')
  const locale = language === 'ar' ? 'ar-QA' : 'en-GB'
  const drawDate = countdown?.label === 'Next draw' ? new Intl.DateTimeFormat(locale, {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar',
  }).format(countdown.at) : undefined

  return (
    <View style={styles.timer}>
      <Ionicons name="time-outline" size={20} color={colors.blue} accessible={false} />
      <View style={styles.timerCopy}>
        <Text style={styles.timerTitle}>{t(countdown?.label ?? 'Entries closed')}</Text>
        {drawDate ? <Text style={styles.timerDate}>{drawDate}</Text> : null}
      </View>
      {countdown ? <Text style={styles.timerTime}>{days > 0 ? `${t('{days}d', { days: bookingNumber(days, language) })} ` : ''}{time}</Text> : null}
    </View>
  )
}

function RankRow({ rank, name, entries, isYou, footer = false }: {
  rank: number | null; name: string | null; entries: number; isYou: boolean; footer?: boolean
}) {
  const { t, language } = useAppLanguage()
  const rankLabel = rank == null ? '—' : `${footer ? '#' : ''}${bookingNumber(rank, language)}`
  const label = isYou ? t('You') : name || t('Helpy customer')
  const initials = label.split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase()
  const entryLabel = t(entries === 1 ? '1 entry' : '{count} entries', { count: bookingNumber(entries, language) })
  const spokenRank = rank == null ? t('Unranked') : t('Rank {rank}', { rank: bookingNumber(rank, language) })

  return (
    <View accessible accessibilityLabel={`${spokenRank}, ${label}, ${entryLabel}`}
      style={[styles.row, !footer && styles.listRow, isYou && styles.yourRow]}>
      <Text style={[styles.rank, footer && styles.footerRank]}>{rankLabel}</Text>
      <View style={[styles.avatar, { backgroundColor: isYou ? '#c6e1ff' : avatarColors[((rank ?? 1) - 1) % avatarColors.length] }]}>
        <Text style={styles.initials}>{initials}</Text>
      </View>
      <Text numberOfLines={1} style={styles.name}>{label}</Text>
      <Text style={[styles.entries, isYou && styles.yourEntries]}>{entryLabel}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  top: { paddingHorizontal: space.xl, paddingBottom: space.sm, backgroundColor: colors.categoryTint },
  hero: { backgroundColor: colors.categoryTint, borderBottomStartRadius: radius.sheet, borderBottomEndRadius: radius.sheet,
    paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.md },
  heroRow: { flexDirection: 'row', alignItems: 'center' },
  heroCopy: { flex: 1, gap: space.sm, paddingVertical: space.sm },
  title: { color: colors.ink, fontSize: 36, fontWeight: '900', letterSpacing: -1.1 },
  rtlText: { textAlign: 'right', letterSpacing: 0 },
  dateChip: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs, backgroundColor: '#d3e8ff' },
  dateText: { color: '#174584', fontSize: 13, fontWeight: '700' },
  rule: { color: colors.ink, fontSize: 14, fontWeight: '500' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 9, paddingHorizontal: space.md,
    borderRadius: radius.lg, backgroundColor: '#f9fcff', borderWidth: StyleSheet.hairlineWidth, borderColor: '#cddff5' },
  timerCopy: { flex: 1 },
  timerTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  timerDate: { color: '#536784', fontSize: 12, marginTop: 2 },
  timerTime: { color: '#174584', fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  listTitle: { marginHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.sm, color: colors.ink, fontSize: 23, fontWeight: '800' },
  row: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, paddingHorizontal: space.md },
  listRow: { marginHorizontal: space.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider },
  yourRow: { minHeight: 54, borderWidth: 1, borderBottomWidth: 1, borderColor: colors.blue, borderRadius: radius.md, backgroundColor: colors.categoryTint },
  rank: { minWidth: 28, color: colors.ink, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  footerRank: { minWidth: 45 },
  avatar: { minWidth: 31, height: 26, paddingHorizontal: space.xs, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  initials: { color: '#19345e', fontSize: 11, fontWeight: '800' },
  name: { flex: 1, color: colors.ink, fontSize: 15, fontWeight: '700' },
  entries: { color: '#344766', fontSize: 14, fontWeight: '500' },
  yourEntries: { color: colors.ink, fontWeight: '800' },
  footer: { backgroundColor: colors.white, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.cardBorder,
    paddingHorizontal: space.lg, paddingTop: space.sm },
})
