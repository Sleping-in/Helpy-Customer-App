import { useAppLanguage } from '../../lib/app-language'
import { Ionicons } from '@expo/vector-icons'
import { useRef, useState } from 'react'
import {
  FlatList, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { CountryCode } from 'libphonenumber-js'
import { countries, matchCountry, parsePhoneDraft, type PhoneDraft } from '../../lib/phone'
import { BottomSheet } from '../BottomSheet'
import { AuthFieldError, invalidInput } from './AuthFeedback'
import { authBlue, authForm, authInk } from './AuthPanel'

export function PhoneField({ value, onChange, onNext, inputRef, error }: {
  value: PhoneDraft; onChange: (value: PhoneDraft) => void; onNext: () => void
  inputRef?: React.RefObject<TextInput | null>; error?: string
}) {
  const { t } = useAppLanguage()
  const selfRef = useRef<TextInput>(null)
  const input = inputRef ?? selfRef
  const { height } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  const [visible, setVisible] = useState(false)
  const [query, setQuery] = useState('')
  const restoreFocus = useRef(false)

  const myCountry = countries.find(country => country.code === value.country)
  const matches = query.trim() ? matchCountry(query) : [
    ...(myCountry ? [myCountry] : []),
    ...countries.filter(country => country.code !== value.country),
  ]

  function present() {
    restoreFocus.current = input.current?.isFocused() ?? false
    Keyboard.dismiss()
    setQuery('')
    setVisible(true)
  }

  function dismiss(selection?: { country: CountryCode; callingCode: string }) {
    if (selection) onChange({ ...value, ...selection })
    Keyboard.dismiss()
    setVisible(false)
  }

  function restore() {
    if (restoreFocus.current) input.current?.focus()
    restoreFocus.current = false
  }

  return (
    <View style={authForm.field}>
      <Text style={authForm.label}>{t('Mobile number')}</Text>
      <View style={[styles.combined, !!error && invalidInput]}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Country code +{code}', { code: value.callingCode })}
          accessibilityHint={t('Opens country code picker')} onPress={present} style={styles.prefix}>
          <Text style={styles.code}>+{value.callingCode}</Text>
          <Ionicons name="chevron-down" size={15} color={authInk} />
        </Pressable>
        <TextInput
          ref={input}
          accessibilityLabel={t('Mobile number')}
          accessibilityHint={error}
          autoComplete={Platform.OS === 'ios' ? undefined : 'tel'}
          textContentType={Platform.OS === 'ios' ? 'telephoneNumber' : undefined}
          keyboardType="phone-pad"
          value={value.text}
          onChangeText={text => onChange(parsePhoneDraft(value, text))}
          returnKeyType="done"
          onSubmitEditing={onNext}
          placeholder={t('Enter mobile number')}
          placeholderTextColor="#6b7280"
          style={styles.number}
        />
      </View>
      <AuthFieldError message={error} />
      <BottomSheet visible={visible} onClose={() => dismiss()} onDismiss={restore} keyboard backdropLabel={t('Dismiss country code picker')}
        style={[styles.sheet, { maxHeight: height * 0.8, paddingBottom: Math.max(8, bottom) }]}>
        <View style={styles.handle} />
        <View style={styles.sheetTop}>
          <Text accessibilityRole="header" style={styles.title}>{t('Country code')}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Close country code picker')} onPress={() => dismiss()} style={styles.close}>
            <Ionicons name="close" size={22} color={authInk} />
          </Pressable>
        </View>
        <TextInput accessibilityLabel={t('Search country or code')} placeholder={t('Search country or code')}
          value={query} onChangeText={setQuery} autoCorrect={false} autoCapitalize="none"
          placeholderTextColor="#6b7280" style={[authForm.input, styles.search]} />
        <FlatList data={matches} keyExtractor={item => item.code} keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag" style={styles.list} initialNumToRender={16}
          ListEmptyComponent={<Text style={styles.empty}>{t('No countries match your search.')}</Text>}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" accessibilityState={{ selected: item.code === value.country }}
              accessibilityLabel={`${item.name}, +${item.callingCode}`} style={styles.row}
              onPress={() => dismiss({ country: item.code, callingCode: item.callingCode })}>
              <Text style={styles.country}>{item.name}</Text>
              <Text style={styles.calling}>+{item.callingCode}</Text>
              {item.code === value.country && <Ionicons name="checkmark" size={18} color={authBlue} />}
            </Pressable>
          )} />
      </BottomSheet>
    </View>
  )
}

const styles = StyleSheet.create({
  combined: { borderWidth: 1, borderColor: '#a9afb9', borderRadius: 12, flexDirection: 'row', minHeight: 50 },
  prefix: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 11, borderRightWidth: 1, borderColor: '#a9afb9' },
  code: { color: authInk, fontWeight: '700', fontSize: 16 },
  number: { color: authInk, flex: 1, fontSize: 16, paddingHorizontal: 12, paddingVertical: 10 },
  sheet: { flex: 1, backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20 },
  handle: { marginTop: 9, width: 34, height: 4, borderRadius: 4, backgroundColor: '#c3c7ce', alignSelf: 'center' },
  sheetTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: authInk, fontWeight: '800', fontSize: 23 },
  close: { height: 44, width: 44, alignItems: 'center', justifyContent: 'center' },
  search: { marginBottom: 8 },
  list: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 51, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#d6dae1' },
  country: { color: authInk, fontSize: 16, fontWeight: '600', flex: 1 },
  calling: { color: '#505968', fontSize: 15 },
  empty: { paddingVertical: 16, color: '#505968' },
})
