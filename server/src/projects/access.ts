import {
  isManager,
  projectRole,
  type AccessRole,
  type Editor,
  type FigcraftAccess,
  type ProjectRole,
} from '@workspace/shared'

export type Role = AccessRole
const rights = {
  viewer: 'view',
  commenter: 'comment',
  editor: 'edit',
  owner: 'edit',
  admin: 'edit',
} as const satisfies Record<Role, FigcraftAccess>

// SQL only joins grants through the caller's membership of the parent team.
export function projectAccess(ownsTeam: boolean, granted: ProjectRole | null, admin = false): Role | null {
  if (ownsTeam) return 'owner'
  if (admin) return 'admin'
  return projectRole.safeParse(granted).data ?? null
}

export function fileAccess(project: Role | null, override: ProjectRole | null | undefined): Role | null {
  if (isManager(project) || override === undefined) return project
  return projectRole.safeParse(override).data ?? null
}

export function editorAccess(role: Role, target: Editor): FigcraftAccess {
  if (!Object.hasOwn(rights, role)) throw Error('Unknown project role')
  return target === 'desktop' ? rights[role] : 'view'
}

export function canEditFiles(role: Role) {
  return rights[role] === 'edit'
}

export function canMoveFile(role: Role, from: string, to: string) {
  return from === to && isManager(role)
}
