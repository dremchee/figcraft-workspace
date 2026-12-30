import { computed } from 'vue'
import { ApiError } from './api'
import { t, locale } from './i18n.ts'
export { invite, request, uploadArchive, type Grant } from './api'
export type { Catalog, Design } from '@workspace/shared'
export const labels = {
  owner: 'role.owner',
  admin: 'role.admin',
  editor: 'role.editor',
  viewer: 'role.viewer',
  commenter: 'role.commenter',
} as const
export const date = computed(
  () => new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
)

export function message(e: unknown) {
  if (e instanceof ApiError) return t(e.code)
  return e instanceof Error ? e.message : t('errors.action')
}

export const colors = ['#688ebb', '#ce8058', '#9181bc', '#589888', '#e0af4b', '#ca7a9e', '#858895']
export const colorNames = [
  'color.blue',
  'color.orange',
  'color.purple',
  'color.green',
  'color.yellow',
  'color.pink',
  'color.gray',
] as const
export const timeOf = (doc: import('@workspace/shared').Design) => doc.openedAt || doc.importedAt
function relative(style: 'narrow' | 'short') {
  return computed(() => new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto', style }))
}
const full = relative('short')
const narrow = relative('narrow')
export function ago(timestamp: string, compact = false) {
  const minutes = Math.floor((Date.now() - Date.parse(timestamp)) / 60000)
  const formatter = compact ? narrow.value : full.value
  if (minutes < 1) return t('catalog.now')
  if (minutes < 60) return formatter.format(-minutes, 'minute')
  if (minutes < 1440) return formatter.format(-Math.floor(minutes / 60), 'hour')
  if (minutes < 10080) return formatter.format(-Math.floor(minutes / 1440), 'day')
  return new Date(timestamp).toLocaleDateString(locale.value)
}

export type Page = 'admin' | 'manage' | 'catalog' | 'access' | 'settings' | 'profile'
export const sections = { recent: 'nav.recent', all: 'nav.all', projects: 'nav.projects' } as const
export const sorts = { time: 'catalog.sortOpened', name: 'catalog.sortName', added: 'catalog.sortAdded' } as const
