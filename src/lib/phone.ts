import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js'
import countryNames from './country-names.json'

export type PhoneDraft = { country?: CountryCode; callingCode: string; text: string }
export const qatarPhone: PhoneDraft = { country: 'QA', callingCode: '974', text: '' }

const names: Partial<Record<CountryCode, string>> = countryNames
export const countries = getCountries().map(code => ({
  code,
  name: names[code] ?? code,
  callingCode: getCountryCallingCode(code),
})).sort((a, b) => a.name.localeCompare(b.name))

export const matchCountry = (query: string) => {
  const trimmed = query.trim().toLowerCase()
  const dial = trimmed.replace(/^\+/, '')
  return countries.filter(country =>
    country.name.toLowerCase().includes(trimmed)
      || country.code.toLowerCase() === trimmed
      || (/^\d+$/.test(dial) && country.callingCode.startsWith(dial)),
  )
}

export function asciiDigits(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))
}

export function parsePhoneDraft(previous: PhoneDraft, input: string): PhoneDraft {
  const text = asciiDigits(input)
  const international = text.trim().replace(/^00(?=[1-9])/, '+')
  const hasPrefix = international.startsWith('+')
  const digitsAdded = text.replace(/\D/g, '').length - previous.text.replace(/\D/g, '').length
  if (!hasPrefix && (digitsAdded < 2 || toInternationalPhone({ ...previous, text }))) return { ...previous, text }
  const phone = parsePhoneNumberFromString(hasPrefix ? international : `+${international}`, { extract: false })
  if (!phone) return { ...previous, text }
  if (!hasPrefix && !phone.isValid()) return { ...previous, text }
  const country = phone.country
    ?? (previous.callingCode === phone.countryCallingCode ? previous.country : undefined)
  return { country, callingCode: phone.countryCallingCode, text: phone.nationalNumber }
}

export function toInternationalPhone(value: PhoneDraft) {
  const input = asciiDigits(value.text).trim()
  const text = input.replace(/^00(?=[1-9])/, '+')
  const phone = text.startsWith('+')
    ? parsePhoneNumberFromString(text, { extract: false })
    : value.country
      ? parsePhoneNumberFromString(text, { defaultCountry: value.country, extract: false })
      : parsePhoneNumberFromString(`+${value.callingCode}${text}`, { extract: false })
  return phone?.isValid() ? phone.number.slice(1) : null
}
