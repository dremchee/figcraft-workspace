import { languages } from './locales/languages.ts'
import en from './locales/en.ts'

export { en }
export type MessageKey = keyof typeof en
export type ErrorKey = Extract<MessageKey, `errors.${string}`>
export type Dictionary = Record<MessageKey, string>

export function isErrorKey(value: unknown): value is ErrorKey {
  return typeof value === 'string' && value.startsWith('errors.') && Object.hasOwn(en, value)
}

export { languages }
export type Language = keyof typeof languages

export function matchLanguage(preferences: readonly string[]): Language {
  const available = Object.keys(languages) as Language[]
  for (const tag of preferences) {
    const base = tag.toLowerCase().split(/[-_]/)[0]
    const match = available.find(language => language.split('-')[0] === base)
    if (match) return match
  }
  return 'en'
}
