import { computed, shallowRef, watch } from 'vue'
import { en, languages, matchLanguage, type Dictionary, type Language, type MessageKey } from '@workspace/shared/i18n'
import { preference } from './preference.ts'

const loaders = {
  ru: () => import('@workspace/shared/locales/ru'),
  es: () => import('@workspace/shared/locales/es'),
  fr: () => import('@workspace/shared/locales/fr'),
  de: () => import('@workspace/shared/locales/de'),
  'pt-BR': () => import('@workspace/shared/locales/pt-BR'),
  'zh-CN': () => import('@workspace/shared/locales/zh-CN'),
  ja: () => import('@workspace/shared/locales/ja'),
} satisfies Record<Exclude<Language, 'en'>, () => Promise<{ default: Dictionary }>>

const supported = Object.keys(languages) as Language[]
export const language = preference('language', ['auto', ...supported] as const, 'auto')
const active = shallowRef<{ locale: Language; messages: Dictionary }>({ locale: 'en', messages: en })
export const locale = computed(() => active.value.locale)

async function loadLanguage(choice: typeof language.value) {
  const code = choice === 'auto' ? matchLanguage(typeof window === 'undefined' ? [] : navigator.languages) : choice
  try {
    const messages = code === 'en' ? en : (await loaders[code]()).default
    // A slower request must never replace a newer selection.
    if (choice !== language.value) return
    active.value = { locale: code, messages }
    if (typeof document !== 'undefined') document.documentElement.lang = code
  } catch {
    // Keep the application usable if a locale chunk is unavailable.
    if (choice === language.value) language.value = 'en'
  }
}

export const languageReady = loadLanguage(language.value)
watch(language, loadLanguage)

type Fields<S extends string> = S extends `${string}{${infer Name}}${infer Tail}` ? Name | Fields<Tail> : never
type Params<K extends MessageKey> =
  Fields<(typeof en)[K]> extends never ? [] : [Record<Fields<(typeof en)[K]>, string | number>]

export function t<K extends MessageKey>(key: K, ...args: Params<K>): string {
  const text = active.value.messages[key]
  const params: Record<string, string | number> | undefined = args[0]
  return params ? text.replace(/\{(\w+)\}/g, (_, field) => String(params[field])) : text
}

const plural = computed(() => new Intl.PluralRules(locale.value))
const numbers = computed(() => new Intl.NumberFormat(locale.value))
export function countLabel(type: 'member' | 'design', n: number) {
  const form = plural.value.select(n)
  return t(`count.${type}.${form === 'one' || form === 'few' ? form : 'other'}`, { n: numbers.value.format(n) })
}

export function fileSize(bytes: number) {
  if (bytes / 1048576 < 0.01) return bytes.toLocaleString(locale.value, { style: 'unit', unit: 'byte' })
  return t('common.fileSize', { size: (bytes / 1048576).toLocaleString(locale.value, { maximumFractionDigits: 2 }) })
}
