import { Platform, Text, TextInput, View } from 'react-native'
import { useAppLanguage } from '../../lib/app-language'
import { AuthFieldError, invalidInput } from './AuthFeedback'
import { authForm } from './AuthPanel'

export const normalizedEmail = (value: string) => value.trim().toLowerCase()
export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)

export function EmailField({ value, onChange, onNext, next = false, inputRef, editable = true, error }: {
  value: string; onChange: (value: string) => void; onNext: () => void; next?: boolean; editable?: boolean; error?: string
  inputRef?: React.Ref<TextInput>
}) {
  const { t } = useAppLanguage()
  return (
    <View style={authForm.field}>
      <Text style={authForm.label}>{t('Email address')}</Text>
      <TextInput
        ref={inputRef}
        accessibilityLabel={t('Email address')}
        accessibilityHint={error ? t(error) : undefined}
        editable={editable}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={Platform.OS === 'ios' ? undefined : 'email'}
        textContentType={Platform.OS === 'ios' ? 'emailAddress' : undefined}
        keyboardType="email-address"
        returnKeyType={next ? 'next' : 'send'}
        submitBehavior={next ? 'submit' : 'blurAndSubmit'}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onNext}
        placeholder="you@example.com"
        placeholderTextColor="#6b7280"
        style={[authForm.input, { writingDirection: 'ltr' }, !!error && invalidInput]}
      />
      <AuthFieldError message={error} />
    </View>
  )
}
