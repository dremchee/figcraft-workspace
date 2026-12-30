import { z } from 'zod'
import { designName, projectRole, type ProjectRole } from './roles.ts'
import { editor } from './editor.ts'

const email = z.email().max(254).toLowerCase()
const password = z.string().min(12).max(128)
const token = z.string().regex(/^[\w-]{43}$/)
const projectId = z.uuid()
const teamId = z.uuid()
const fileId = z.string().regex(/^[a-f0-9]{16}$/)
const userId = z.string().min(1).max(128)
const action = <T extends string, S extends z.ZodRawShape>(name: T, fields: S) =>
  z.strictObject({ action: z.literal(name), ...fields })

export const command = z.discriminatedUnion('action', [
  action('login', { email, password }),
  action('logout', {}),
  action('readNotifications', { ids: z.array(z.uuid()).min(1).max(100) }),
  action('register', { token, name: designName, password }),
  action('lookup', { token }),
  action('accept', { token }),
  action('team', { name: designName }),
  action('renameTeam', { teamId, name: designName }),
  action('project', { teamId, name: designName, color: z.number().int().min(0).max(6).optional() }),
  action('invite', { projectId, email, role: projectRole }),
  action('cancel', { id: z.uuid() }),
  action('role', { projectId, userId, role: projectRole.nullable() }),
  action('directory', {}),
  action('suspend', { userId, suspended: z.boolean() }),
  action('transfer', { teamId, userId }),
  action('admin', { teamId, userId, admin: z.boolean() }),
  action('fileRole', { fileId, userId, role: z.union([projectRole, z.literal('inherit'), z.null()]) }),
  action('remove', { teamId, userId }),
  action('create', { projectId, name: designName }),
  action('rename', { fileId, name: designName }),
  action('move', { fileId, projectId }),
  action('open', { fileId, editor: editor }),
  action('disconnect', { fileId }),
  action('share', { fileId, hours: z.number().int().min(1).max(168) }),
  action('unshare', { id: z.uuid() }),
  action('guest', { token }),
])
export type Command = z.infer<typeof command>
export interface Person {
  id: string
  email: string
  name: string
}
export interface DirectoryUser extends Person {
  suspended: boolean
  workspaceAdmin: boolean
}
export interface Team {
  id: string
  name: string
  owner: boolean
  admin: boolean
  pending: number
}
export type AccessRole = ProjectRole | 'owner' | 'admin'
export function isManager(role: AccessRole | null) {
  return role === 'owner' || role === 'admin'
}
export function managesTeam(team?: Team) {
  return !!(team?.owner || team?.admin)
}
export interface Project {
  id: string
  teamId: string
  name: string
  color: number
  role: AccessRole | null
}
export interface Design {
  role: AccessRole
  id: string
  projectId: string
  name: string
  importedAt: string
  openedAt: string | null
  bytes: number | null
  thumbnail: string | null
}
export interface Invitation {
  id: string
  projectId: string
  email: string
  role: ProjectRole
  expiresAt: string
}
export interface Catalog {
  user: Person & { workspaceAdmin: boolean }
  teams: Team[]
  projects: Project[]
  documents: Design[]
  members: (Person & { teamId: string; admin: boolean; owner: boolean })[]
  fileGrants: { userId: string; fileId: string; role: ProjectRole | null }[]
  grants: { userId: string; projectId: string; role: ProjectRole }[]
  invitations: Invitation[]
  guests: { id: string; fileId: string; expiresAt: string }[]
}

export const notificationKinds = [
  'joined',
  'granted',
  'changed',
  'revoked',
  'removed',
  'promoted',
  'demoted',
  'ownership',
  'fileChanged',
  'fileRevoked',
] as const
export interface WorkspaceNotification {
  id: string
  kind: (typeof notificationKinds)[number]
  team: string
  project: string | null
  projectId: string | null
  fileId: string | null
  design: string | null
  member: string | null
  role: ProjectRole | null
  createdAt: string
  read: boolean
}
export interface NotificationFeed {
  userId: string
  unread: number
  items?: WorkspaceNotification[]
}
