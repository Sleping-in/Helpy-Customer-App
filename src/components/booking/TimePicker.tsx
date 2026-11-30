import { useAppLanguage } from '../../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { bookingNumber, dateLabel, dayAfter, timeLabel, type Slot } from '../../lib/booking'
import { colors, radius, space } from '../../lib/theme'
import { useReducedMotion } from '../auth/useReducedMotion'
import { bookingColors, ui } from './BookingUI'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const fullDate = (day: string) => dateLabel(day, { weekday: 'long', day: 'numeric', month: 'long' })
const monthOf = (day: string) => `${day.slice(0, 7)}-01`

export function TimePicker({ firstDate, date, slots, selected, loading, error, taken, onDate, onTime, retry, reschedule = false }: {
  firstDate: string
  date: string
  slots: Slot[]
  selected: string
  loading: boolean
  error?: string
  taken?: string
  reschedule?: boolean
  onDate: (day: string) => void
  onTime: (slot: Slot) => void
  retry: () => void
}) {
  const { t } = useAppLanguage()
  const [month, setMonth] = useState<string>()
  const reduceMotion = useReducedMotion()
  const dateRail = useRef<ScrollView>(null)
  const railWidth = useRef(0)
  const railOffset = useRef(0)
  const dayPositions = useRef<Record<string, { x: number; width: number }>>({})
  const dates = Array.from({ length: 30 }, (_, index) => dayAfter(firstDate, index))
  const lastDate = dates[dates.length - 1]

  function chooseDate(day: string) {
    setMonth(undefined)
    onDate(day)
    const position = dayPositions.current[day]
    if (position && (position.x < railOffset.current || position.x + position.width > railOffset.current + railWidth.current)) {
      dateRail.current?.scrollTo({ x: Math.max(0, position.x - space.xs), animated: !reduceMotion })
    }
  }

  const times = slots.map(slot => {
    const active = selected === slot.slot
    const label = timeLabel(slot.slot.split('-')[0])
    return <Pressable key={`${slot.date}-${slot.slot}`} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ selected: active }} onPress={() => onTime(slot)}
      style={[styles.time, reschedule && styles.gridTime, active && styles.timeActive]}>
      <Text style={styles.timeText}>{label}</Text>
    </Pressable>
  })

  return <View style={styles.section}>
    {!reschedule ? <Text accessibilityRole="header" style={ui.title}>{t('Date and time')}</Text> : null}
    <View style={styles.monthRow}>
      <Text style={[ui.copy, styles.month]}>{dateLabel(date, { month: 'long', year: 'numeric' })}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Calendar')} accessibilityState={{ expanded: Boolean(month) }}
        style={styles.calendarButton} onPress={() => setMonth(current => current ? undefined : monthOf(date))}>
        <Ionicons name="calendar-outline" size={18} color={colors.blue} />
        <Text style={ui.link}>{t('Calendar')}</Text>
      </Pressable>
    </View>
    {month ? <BookingCalendar month={month} date={date} firstDate={firstDate} lastDate={lastDate}
      onMonth={setMonth} onDate={chooseDate} /> : null}
    <ScrollView ref={dateRail} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}
      accessibilityLabel={t('Appointment dates')} onLayout={event => { railWidth.current = event.nativeEvent.layout.width }}
      onScroll={event => { railOffset.current = event.nativeEvent.contentOffset.x }} scrollEventThrottle={32}>
      {dates.map(day => {
        const active = day === date
        return <Pressable key={day} accessibilityRole="button" accessibilityLabel={fullDate(day)}
          onLayout={event => { dayPositions.current[day] = event.nativeEvent.layout }}
          accessibilityState={{ selected: active }} onPress={() => chooseDate(day)} style={[styles.date, active && styles.dateActive]}>
          <Text style={[styles.weekday, active && styles.white]}>{dateLabel(day, { weekday: 'short' })}</Text>
          <Text style={[styles.day, active && styles.white]}>{bookingNumber(Number(day.slice(-2)))}</Text>
        </Pressable>
      })}
    </ScrollView>
    {taken ? <View accessibilityRole="alert" style={[styles.notice, styles.taken]}>
      <Ionicons name="time-outline" color="#905500" size={21} />
      <View style={styles.noticeCopy}>
        <Text style={ui.label}>{t('{time} is no longer available', { time: taken })}</Text>
        <Text style={ui.copy}>{t('Choose another time below.')}</Text>
      </View>
    </View> : null}
    {loading ? <ActivityIndicator accessibilityLabel={t('Checking available times')} color={colors.blue} style={styles.spinner} />
      : error ? <View accessibilityRole="alert" style={styles.empty}>
        <Text style={ui.label}>{t('Couldn’t load times')}</Text>
        <Text style={ui.copy}>{t(error)}</Text>
        <Pressable accessibilityRole="button" onPress={retry} style={ui.linkButton}><Text style={ui.link}>{t('Try again')}</Text></Pressable>
      </View> : slots.length ? reschedule ? <>
        <Text accessibilityRole="header" style={ui.label}>{t('Available times')}</Text>
        <View style={styles.timeGrid}>{times}</View>
      </> : <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail} accessibilityLabel={t('Available appointment times')}>{times}</ScrollView>
      : <View style={styles.empty}>
        <Ionicons name="calendar-outline" size={23} color={colors.ink} />
        <Text style={ui.label}>{t('No times available')}</Text>
        <Text style={ui.copy}>{t('Choose another day to check availability.')}</Text>
        {date < lastDate && <Pressable accessibilityRole="button" onPress={() => chooseDate(dayAfter(date))} style={styles.next}>
          <Text style={ui.link}>{t('Check {date}', { date: dateLabel(dayAfter(date), { weekday: 'short', day: 'numeric', month: 'short' }) })}</Text>
        </Pressable>}
      </View>}
  </View>
}

function BookingCalendar({ month, date, firstDate, lastDate, onMonth, onDate }: {
  month: string; date: string; firstDate: string; lastDate: string
  onMonth: (month: string) => void; onDate: (day: string) => void
}) {
  const { t, rtl } = useAppLanguage()
  const start = new Date(`${month}T12:00:00Z`)
  const leading = start.getUTCDay()
  start.setUTCMonth(start.getUTCMonth() + 1)
  const next = start.toISOString().slice(0, 10)
  const days = Number(dayAfter(next, -1).slice(-2))
  const previous = monthOf(dayAfter(month, -1))
  const canGoBack = month > monthOf(firstDate)
  const canGoForward = next <= monthOf(lastDate)

  return <View style={styles.calendar}>
    <View style={styles.monthRow}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Previous month')} accessibilityState={{ disabled: !canGoBack }}
        disabled={!canGoBack} onPress={() => onMonth(previous)} style={styles.monthArrow}>
        <Ionicons name={rtl ? 'chevron-forward' : 'chevron-back'} color={canGoBack ? colors.ink : colors.muted} size={21} />
      </Pressable>
      <Text accessibilityRole="header" style={ui.label}>{dateLabel(month, { month: 'long', year: 'numeric' })}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Next month')} accessibilityState={{ disabled: !canGoForward }}
        disabled={!canGoForward} onPress={() => onMonth(next)} style={styles.monthArrow}>
        <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} color={canGoForward ? colors.ink : colors.muted} size={21} />
      </Pressable>
    </View>
    <View style={styles.calendarGrid}>
      {weekdays.map(day => <Text key={day} style={[styles.calendarCell, styles.calendarWeekday]}>{t(day)}</Text>)}
      {Array.from({ length: leading + days }, (_, index) => {
        if (index < leading) return <View key={index} style={styles.calendarCell} />
        const day = dayAfter(month, index - leading)
        const active = day === date
        const disabled = day < firstDate || day > lastDate
        return <Pressable key={day} accessibilityRole="button" accessibilityLabel={t('Select {name}', { name: fullDate(day) })}
          accessibilityState={{ selected: active, disabled }} disabled={disabled} onPress={() => onDate(day)}
          style={[styles.calendarCell, styles.calendarDay, active && styles.dateActive]}>
          <Text style={[ui.label, disabled && styles.unavailableDay, active && styles.white]}>{bookingNumber(index - leading + 1)}</Text>
        </Pressable>
      })}
    </View>
  </View>
}

const styles = StyleSheet.create({
  section: { gap: 9 },
  month: { fontWeight: '700' },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  calendarButton: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 44 },
  calendar: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.sheetDivider, padding: space.xs },
  monthArrow: { minWidth: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calendarCell: { width: '14.28%' },
  calendarWeekday: { color: bookingColors.copy, fontSize: 12, fontWeight: '600', textAlign: 'center', paddingVertical: space.xs },
  calendarDay: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  unavailableDay: { color: colors.muted },
  rail: { gap: space.xs, flexGrow: 1, paddingEnd: space.xs },
  date: { minWidth: 66, paddingHorizontal: 10, paddingVertical: 10, minHeight: 64, alignItems: 'center', justifyContent: 'center', backgroundColor: bookingColors.surface, borderRadius: radius.md },
  dateActive: { backgroundColor: colors.blue },
  weekday: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  day: { color: colors.ink, fontSize: 23, fontWeight: '800' },
  white: { color: colors.white },
  time: { minWidth: 110, flexGrow: 1, minHeight: 47, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: bookingColors.surface, borderWidth: 1.5, borderColor: 'transparent' },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  gridTime: { flexBasis: '31.5%', flexGrow: 0, minWidth: 0, paddingHorizontal: space.xs },
  timeActive: { backgroundColor: colors.categoryTint, borderColor: colors.blue },
  timeText: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  spinner: { height: 52 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md },
  taken: { backgroundColor: bookingColors.amber },
  noticeCopy: { flex: 1 },
  empty: { backgroundColor: bookingColors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.xs, alignItems: 'center' },
  next: { minHeight: 44, justifyContent: 'center' },
})
