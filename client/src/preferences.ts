import type { Design, Editor, Project } from '@workspace/shared'
import { watch } from 'vue'
import { preference } from './preference'

export const themes = { light: 'settings.light', dark: 'settings.dark', system: 'settings.system' } as const
export const destinations = {
  ask: 'open.ask',
  preview: 'viewer.preview',
  web: 'open.web',
  desktop: 'settings.desktop',
} as const
export const theme = preference('theme', ['light', 'dark', 'system'] as const, 'system')
export const destination = preference('open', ['ask', 'preview', 'web', 'desktop'] as const, 'ask')
export const layout = preference('layout', ['grid', 'list'] as const, 'grid')
watch(
  theme,
  value => {
    document.documentElement.dataset.theme = value
  },
  { immediate: true },
)

// Older catalogs only carry the project role. A file-specific role always takes precedence.
export function designRole(doc?: Design, project?: Project) {
  return doc?.role ?? project?.role ?? 'viewer'
}

// Modified clicks and copied card URLs always have a usable browser destination.
export function cardHref(doc: Design, project?: Project, target: Editor | 'ask' = destination.value) {
  const view = '/view/' + doc.id
  if (target !== 'web' || !project) return view
  return designRole(doc, project) === 'viewer' ? view + '?engine=web' : '/edit/' + doc.id
}
