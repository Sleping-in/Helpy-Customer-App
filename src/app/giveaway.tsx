import { Link, router, useIsFocused } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { AppState, FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AccountLoading, AccountNotice } from '../components/account/AccountUI'
import { goBack, RoundButton } from '../components/booking/BookingUI'
import { useAppLanguage } from '../lib/app-language'
import { bookingNumber, money, useBookingSession } from '../lib/booking'
import { giveawayCountdown, loadGiveaway, type GiveawayCampaign, type GiveawayLeader } from '../lib/giveaway'
import { HelpyApiError } from '../lib/helpy-api'
import { colors, radius, space } from '../lib/theme'
import { useAccountData } from '../lib/use-account-data'

const helper = require('../../assets/helpy/giveaway/helper.png')
const heroBlue = '#101CD3'
const podiumBlue = '#142888'
const perforationDots = Array.from({ length: 7 }, (_, index) => index)
const drawDayOptions = { day: 'numeric', month: 'short', timeZone: 'Asia/Qatar' } as const
const drawTimeOptions = { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Qatar' } as const
const drawDates = {
  en: new Intl.DateTimeFormat('en-GB', drawDayOptions),
  ar: new Intl.DateTimeFormat('ar-QA', drawDayOptions),
}
const drawTimes = {
  en: new Intl.DateTimeFormat('en-US', drawTimeOptions),
  ar: new Intl.DateTimeFormat('ar-QA', drawTimeOptions),
}

export default function GiveawayScreen() {
  const session = useBookingSession()
  return <Leaderboard key={session} />
}

function Leaderboard() {
  const { t, direction } = useAppLanguage()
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
      {focused ? <StatusBar style="light" /> : null}
      <View style={[styles.statusInset, { height: top }]} />
      {ready ? (
        <>
          <View pointerEvents="none" style={styles.refreshBackdrop} />
          <FlatList
            data={data.leaders.slice(3)}
            keyExtractor={row => String(row.rank)}
            renderItem={({ item }) => <RankRow rank={item.rank} entries={item.entries} name={item.display_name} isYou={item.is_you} />}
            ListHeaderComponent={
              <>
                <GiveawayHero campaign={data.campaign} receivedAt={data.receivedAt} />
                <Text accessibilityRole="header" style={styles.listTitle}>{t('Top 100')}</Text>
                {data.leaders.length ? <Podium leaders={data.leaders} /> : null}
              </>
            }
            ListEmptyComponent={!data.leaders.length ? <AccountNotice icon="ticket-outline" title={t('No entries yet')} /> : null}
            contentContainerStyle={[styles.listContent, { paddingBottom: showFooter ? space.sm : bottom + space.lg }]}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)}
                tintColor={colors.white} colors={[heroBlue]} progressBackgroundColor={colors.white} />
            }
          />
          {showFooter ? (
            <View style={[styles.footer, { paddingBottom: bottom + space.sm }]}>
              <RankRow rank={data.me.rank} entries={data.me.entries} name={null} isYou variant="footer" />
            </View>
          ) : null}
        </>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: bottom + space.lg }}>
          <GiveawayHero />
          {error ? (
            <AccountNotice
              icon={signIn ? 'person-outline' : 'cloud-offline-outline'}
              title={t(signIn ? 'Sign in to see your entries' : 'Couldn’t load the leaderboard')}
              action={t(signIn ? 'Sign in' : 'Try again')}
              onPress={() => signIn ? router.push({ pathname: '/sign-in', params: { returnTo: 'giveaway' } }) : void load()}
            />
          ) : loading ? <AccountLoading /> : null}
        </ScrollView>
      )}
    </View>
  )
}

function GiveawayHero({ campaign, receivedAt }: { campaign?: GiveawayCampaign; receivedAt?: number }) {
  const { t, language, rtl } = useAppLanguage()
  const { width, fontScale } = useWindowDimensions()
  const artSize = Math.min(264, Math.max(132, width * 0.62 / Math.max(1, fontScale)))
  const titleSize = Math.min(43, Math.max(30, width * 0.108))
  const locale = language === 'ar' ? 'ar-QA' : 'en-GB'
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' })
  const start = campaign ? new Date(campaign.start_date + 'T00:00:00Z') : undefined
  const end = campaign ? new Date(campaign.end_date + 'T00:00:00Z') : undefined
  const dateRange = start && end ? date.formatRange?.(start, end) ?? `${date.format(start)} – ${date.format(end)}` : ''

  return (
    <View>
      <View style={styles.hero}>
        <View style={styles.heroNav}>
          <RoundButton icon={rtl ? 'arrow-forward' : 'arrow-back'} label={t('Go back')} onPress={goBack} white />
          <Link href="/giveaway-rules" asChild>
            <Pressable accessibilityRole="link" style={({ pressed }) => [styles.rulesLink, pressed && styles.rulesLinkPressed]}>
              <Text style={styles.rulesLinkText}>{t('Official rules')}</Text>
            </Pressable>
          </Link>
        </View>
        <View style={[styles.heroBody, { minHeight: Math.max(218, artSize * 0.92 + 24) }]}>
          <Image source={helper} resizeMode="contain" style={[styles.heroArt, { width: artSize, height: artSize }]} accessible={false} />
          <View style={[styles.heroCopy, fontScale > 1.3 && styles.wideHeroCopy]}>
            <Text accessibilityRole="header" style={[styles.title, rtl && styles.rtlText, { fontSize: titleSize }]}>{t('Helpy Giveaway')}</Text>
            {campaign ? (
              <>
                <Text style={[styles.rule, rtl && styles.rtlText]}>{t('Every {amount}\nearns 1 entry', {
                  amount: money(campaign.entry_cost_minor / 100, language),
                })}</Text>
                <Text style={styles.campaignDate}>{dateRange}</Text>
              </>
            ) : null}
          </View>
        </View>
      </View>
      {campaign && receivedAt != null ? <Countdown campaign={campaign} receivedAt={receivedAt} /> : null}
    </View>
  )
}

function Countdown({ campaign, receivedAt }: { campaign: GiveawayCampaign; receivedAt: number }) {
  const { t, language } = useAppLanguage()
  const [tick, setTick] = useState(() => performance.now())
  const now = Date.parse(campaign.server_time) + Math.max(0, tick - receivedAt)
  const countdown = giveawayCountdown(campaign, now)
  const running = Boolean(countdown)

  useEffect(() => {
    if (!running) return
    const interval = setInterval(() => setTick(performance.now()), 1000)
    return () => clearInterval(interval)
  }, [running])

  const seconds = countdown ? Math.max(0, Math.ceil((countdown.at - now) / 1000)) : 0
  const days = Math.floor(seconds / 86400)
  const locale = language === 'ar' ? 'ar-QA' : 'en-GB'
  const units = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2, useGrouping: false })
  const hours = t('{hours}h', { hours: units.format(Math.floor(seconds / 3600) % 24) })
  const minutes = t('{minutes}m', { minutes: units.format(Math.floor(seconds / 60) % 60) })
  const time = days > 0
    ? `${t('{days}d', { days: bookingNumber(days, language) })} ${hours} ${minutes}`
    : `${hours} ${minutes} ${t('{seconds}s', { seconds: units.format(seconds % 60) })}`
  const drawDate = countdown?.label === 'Next draw'
    ? `${drawDates[language].format(countdown.at)} · ${drawTimes[language].format(countdown.at)}`
    : undefined

  return (
    <View style={styles.ticket}>
      <TicketEdge edge="start" />
      <TicketEdge edge="end" />
      <View style={styles.ticketHeading}>
        <Text style={styles.ticketTitle}>{t(countdown?.label ?? 'Entries closed')}</Text>
        {drawDate ? <Text style={styles.ticketDate}>{drawDate}</Text> : null}
      </View>
      {countdown ? <Text style={styles.ticketTime} adjustsFontSizeToFit numberOfLines={1}>{time}</Text> : null}
    </View>
  )
}

function TicketEdge({ edge }: { edge: 'start' | 'end' }) {
  return (
    <View pointerEvents="none" style={[styles.ticketEdge, edge === 'start' ? styles.ticketStart : styles.ticketEnd]}>
      {perforationDots.map(dot => <View key={dot} style={styles.ticketDot} />)}
      <View style={[styles.ticketCut, edge === 'start' ? styles.cutStart : styles.cutEnd]} />
    </View>
  )
}

function Podium({ leaders }: { leaders: GiveawayLeader[] }) {
  const [first, second, third] = leaders
  return (
    <View style={styles.podium}>
      {[second, first, third].map(row => row ? (
        <RankRow key={row.rank} rank={row.rank} name={row.display_name} entries={row.entries} isYou={row.is_you} variant="podium" />
      ) : null)}
    </View>
  )
}

function RankRow({ rank, name, entries, isYou, variant = 'row' }: {
  rank: number | null; name: string | null; entries: number; isYou: boolean; variant?: 'row' | 'footer' | 'podium'
}) {
  const { t, language } = useAppLanguage()
  const footer = variant === 'footer'
  const rankLabel = rank == null ? '—' : `${footer ? '#' : ''}${bookingNumber(rank, language)}`
  const label = isYou ? t('You') : name || t('Helpy customer')
  const entryLabel = t(entries === 1 ? '1 entry' : '{count} entries', { count: bookingNumber(entries, language) })
  const spokenRank = rank == null ? t('Unranked') : t('Rank {rank}', { rank: bookingNumber(rank, language) })
  const accessibilityLabel = `${spokenRank}, ${label}, ${entryLabel}`

  if (variant === 'podium') {
    return (
      <View accessible accessibilityLabel={accessibilityLabel}
        style={[styles.podiumCard, rank === 1 && styles.podiumFirst, isYou && styles.podiumYou]}>
        <Text style={[styles.podiumPlace, rank === 1 && styles.podiumFirstPlace]}>{rankLabel}</Text>
        <Text style={styles.podiumName} numberOfLines={2}>{label}</Text>
        <Text style={styles.podiumEntries}>{entryLabel}</Text>
      </View>
    )
  }

  return (
    <View accessible accessibilityLabel={accessibilityLabel}
      style={[styles.row, footer ? styles.pinnedRow : styles.listRow, isYou && !footer && styles.yourRow]}>
      <Text style={[styles.rank, footer && styles.footerRank]}>{rankLabel}</Text>
      <Text numberOfLines={2} style={[styles.name, footer && styles.footerName]}>{label}</Text>
      <Text style={[styles.entries, isYou && styles.yourEntries, footer && styles.footerText]}>{entryLabel}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  statusInset: { backgroundColor: heroBlue },
  // The white content moves with the list, exposing blue at the top when pulled.
  refreshBackdrop: { position: 'absolute', top: 0, start: 0, end: 0, height: '50%', backgroundColor: heroBlue },
  listContent: { flexGrow: 1, backgroundColor: colors.white },
  hero: { backgroundColor: heroBlue, overflow: 'hidden' },
  heroNav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md,
    paddingHorizontal: space.lg, paddingTop: space.sm, zIndex: 1 },
  rulesLink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.circle,
    backgroundColor: '#ffffff24', flexShrink: 1 },
  rulesLinkPressed: { backgroundColor: '#ffffff40' },
  rulesLinkText: { color: colors.white, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  heroBody: { justifyContent: 'center', paddingHorizontal: space.lg, paddingBottom: 71, paddingTop: space.sm },
  heroArt: { position: 'absolute', end: -22, bottom: 41 },
  heroCopy: { width: '55%', gap: space.sm },
  wideHeroCopy: { width: '62%' },
  title: { color: colors.white, fontWeight: '900', letterSpacing: -1.7 },
  rtlText: { textAlign: 'right', letterSpacing: 0 },
  rule: { color: colors.white, fontSize: 16, fontWeight: '700' },
  campaignDate: { color: '#e1e8ff', fontSize: 12, fontWeight: '600' },
  ticket: {
    marginTop: -60, marginHorizontal: space.lg, minHeight: 100, zIndex: 1, paddingHorizontal: 25, paddingVertical: space.md,
    borderRadius: radius.xl, backgroundColor: '#f7faff', borderWidth: StyleSheet.hairlineWidth, borderColor: '#d4def7',
    justifyContent: 'center', gap: space.xs, shadowColor: podiumBlue, shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.17, shadowRadius: 9, elevation: 3,
  },
  ticketHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.xs },
  ticketTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  ticketDate: { color: '#324765', fontSize: 14, fontWeight: '700' },
  ticketTime: { color: colors.ink, fontSize: 36, fontWeight: '900', fontVariant: ['tabular-nums'], textAlign: 'center' },
  ticketEdge: { position: 'absolute', top: 10, bottom: 10, width: 16, alignItems: 'center', justifyContent: 'space-between' },
  ticketStart: { start: 3 },
  ticketEnd: { end: 3 },
  ticketDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: '#7e97c6' },
  ticketCut: { position: 'absolute', top: 33, width: 12, height: 12, borderRadius: 6, backgroundColor: heroBlue },
  cutStart: { start: -9 },
  cutEnd: { end: -9 },
  listTitle: { marginHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.sm, color: colors.ink, fontSize: 25, fontWeight: '900' },
  podium: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: space.xs, paddingHorizontal: space.lg,
    marginBottom: space.sm },
  podiumCard: { flex: 1, maxWidth: 164, minHeight: 99, minWidth: 0, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: space.xs, paddingVertical: space.sm, borderRadius: radius.lg, backgroundColor: podiumBlue,
    borderWidth: 2, borderColor: '#223da3', gap: 2 },
  podiumFirst: { minHeight: 114, backgroundColor: '#0732D4', borderColor: '#2459ef' },
  podiumYou: { borderColor: '#8ad9ff' },
  podiumPlace: { color: '#e1eaff', fontSize: 25, fontWeight: '900', fontVariant: ['tabular-nums'] },
  podiumFirstPlace: { color: colors.white, fontSize: 33 },
  podiumName: { color: colors.white, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  podiumEntries: { color: '#d6e4ff', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  row: { minHeight: 49, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingHorizontal: space.md },
  listRow: { marginHorizontal: space.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#ccd9ef' },
  yourRow: { minHeight: 54, borderWidth: 1, borderBottomWidth: 1, borderColor: colors.blue, borderRadius: radius.md, backgroundColor: colors.categoryTint },
  rank: { minWidth: 27, color: '#263a76', fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pinnedRow: { minHeight: 54, borderRadius: radius.lg, backgroundColor: heroBlue, paddingHorizontal: space.lg },
  footerRank: { minWidth: 49, color: colors.white, fontSize: 17, fontWeight: '900' },
  footerName: { color: colors.white, borderStartWidth: StyleSheet.hairlineWidth, borderStartColor: '#b8c5ff', paddingStart: space.md },
  footerText: { color: colors.white },
  name: { flex: 1, color: colors.ink, fontSize: 15, fontWeight: '700' },
  entries: { color: '#344766', fontSize: 14, fontWeight: '500' },
  yourEntries: { color: colors.ink, fontWeight: '800' },
  footer: { backgroundColor: colors.white, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.cardBorder,
    paddingHorizontal: space.lg, paddingTop: space.sm },
})
