import type { sections } from './catalog'

export function viewPath(id: string) {
  return '/view/' + encodeURIComponent(id)
}

export function projectPath(id: string) {
  return '/projects/' + encodeURIComponent(id)
}

export function managePath(id: string) {
  return teamPath(id) + '/manage'
}

export function membersPath(id: string) {
  return projectPath(id) + '/members'
}

export function teamPath(id?: string, section: keyof typeof sections = 'recent') {
  const root = id ? '/teams/' + encodeURIComponent(id) : ''
  return section === 'recent' ? root || '/' : root + '/' + section
}
