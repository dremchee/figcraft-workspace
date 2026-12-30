import { and, eq, gt, isNull } from 'drizzle-orm'
import { isManager, type Command } from '@workspace/shared'
import { auth, locked, origin, type Tx } from '../db/index.ts'
import {
  documents,
  fileGrants,
  grants,
  guests,
  invitations,
  links,
  members,
  projects,
  teams,
  user,
} from '../db/schema.ts'
import { canEditFiles, canMoveFile } from '../projects/access.ts'
import { authorized, denied, documentAccess, Failure, manager, permission, type Actor } from './access.ts'
import { fileRole, membership, suspend } from './roles.ts'
import { notify } from './notifications.ts'
import { deadline, digest, mark, secret } from './links.ts'

async function invitation(tx: Tx, token: string) {
  const [row] = await tx
    .select({ invite: invitations, team: teams.name, project: projects.name, teamId: teams.id, ownerId: teams.ownerId })
    .from(invitations)
    .innerJoin(projects, eq(projects.id, invitations.projectId))
    .innerJoin(teams, eq(teams.id, projects.teamId))
    .where(
      and(
        eq(invitations.digest, digest(token)),
        isNull(invitations.revokedAt),
        isNull(invitations.usedAt),
        gt(invitations.expiresAt, new Date()),
      ),
    )
  if (!row) throw new Failure(410, 'errors.invite')
  return row
}
export function lookup(token: string) {
  return locked(async tx => {
    const { invite, project, team } = await invitation(tx, token)
    const [existing] = await tx.select({ id: user.id }).from(user).where(eq(user.email, invite.email))
    return { project, team, role: invite.role, email: invite.email, registered: !!existing }
  })
}
export async function register(input: Extract<Command, { action: 'register' }>) {
  const info = await lookup(input.token)
  if (info.registered) throw new Failure(409, 'errors.existing')
  const { user: created } = await auth.api.signUpEmail({
    body: { email: info.email, name: input.name, password: input.password },
  })
  const [saved] = await locked(tx => tx.select({ id: user.id }).from(user).where(eq(user.id, created.id)))
  if (!saved) throw new Failure(409, 'errors.existing')
  return info.email
}

export function change(actor: Actor, input: Command) {
  return authorized(actor, async tx => {
    switch (input.action) {
      case 'team': {
        const [team] = await tx.insert(teams).values({ ownerId: actor.userId, name: input.name }).returning()
        return { id: team!.id }
      }
      case 'directory':
        if (!actor.workspaceAdmin) return denied()
        return {
          users: await tx
            .select({
              id: user.id,
              name: user.name,
              email: user.email,
              suspended: user.suspended,
              workspaceAdmin: user.workspaceAdmin,
            })
            .from(user)
            .orderBy(user.name),
        }
      case 'suspend':
        return suspend(tx, actor, input.userId, input.suspended)
      case 'renameTeam':
        await manager(tx, actor, input.teamId)
        await tx.update(teams).set({ name: input.name }).where(eq(teams.id, input.teamId))
        break
      case 'project': {
        await manager(tx, actor, input.teamId)
        const [project] = await tx
          .insert(projects)
          .values({ teamId: input.teamId, name: input.name, color: input.color })
          .returning()
        return { id: project!.id }
      }
      case 'invite': {
        const { projectId, email, role } = input
        const access = await permission(tx, actor, projectId)
        if (!isManager(access.role) || email === actor.email) denied()
        const team = await manager(tx, actor, access.teamId)
        const [target] = await tx
          .select({ id: user.id, admin: members.admin, workspaceAdmin: user.workspaceAdmin })
          .from(user)
          .leftJoin(members, and(eq(members.userId, user.id), eq(members.teamId, team.id)))
          .where(eq(user.email, email))
        if (target && (target.id === team.ownerId || target.admin || target.workspaceAdmin)) denied()
        const [already] = await tx
          .select({ id: user.id })
          .from(user)
          .innerJoin(grants, eq(grants.userId, user.id))
          .where(and(eq(user.email, email), eq(grants.projectId, projectId)))
        if (already) throw new Failure(409, 'errors.member')
        await tx
          .update(invitations)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(invitations.email, email),
              eq(invitations.projectId, projectId),
              isNull(invitations.usedAt),
              isNull(invitations.revokedAt),
            ),
          )
        const token = secret()
        const [invite] = await tx
          .insert(invitations)
          .values({
            projectId,
            email,
            role,
            digest: digest(token),
            expiresAt: deadline(48),
          })
          .returning()
        return { id: invite!.id, url: origin + '/invite#' + token }
      }
      case 'cancel': {
        const [row] = await tx.select().from(invitations).where(eq(invitations.id, input.id))
        if (!row || !isManager((await permission(tx, actor, row.projectId)).role)) return denied()
        await tx.update(invitations).set({ revokedAt: new Date() }).where(eq(invitations.id, input.id))
        break
      }
      case 'accept': {
        const { invite, teamId, team, project, ownerId } = await invitation(tx, input.token)
        if (invite.email !== actor.email || actor.userId === ownerId || actor.workspaceAdmin) denied()
        const userId = actor.userId
        await tx.insert(members).values({ teamId, userId }).onConflictDoNothing()
        await tx.insert(grants).values({ projectId: invite.projectId, role: invite.role, userId })
        await tx.update(invitations).set({ usedAt: new Date() }).where(eq(invitations.id, invite.id))
        const details = { team, project, projectId: invite.projectId, role: invite.role }
        await notify(tx, { ...details, userId: ownerId, kind: 'joined', member: actor.name })
        await notify(tx, { ...details, userId, kind: 'granted' })
        return { id: invite.projectId }
      }
      case 'admin':
      case 'transfer':
      case 'role':
      case 'remove':
        return membership(tx, actor, input)
      case 'fileRole':
        return fileRole(tx, actor, input)
      case 'rename': {
        if (!canEditFiles((await documentAccess(tx, actor, input.fileId)).role)) denied()
        await tx.update(documents).set({ name: input.name }).where(eq(documents.id, input.fileId))
        break
      }
      case 'move': {
        const from = await documentAccess(tx, actor, input.fileId)
        const to = await permission(tx, actor, input.projectId)
        if (!canMoveFile(from.role, from.teamId, to.teamId)) denied()
        if (from.projectId === input.projectId) break
        await tx.delete(fileGrants).where(eq(fileGrants.fileId, input.fileId))
        await tx.update(documents).set({ projectId: input.projectId }).where(eq(documents.id, input.fileId))
        await tx.update(guests).set({ revokedAt: new Date() }).where(eq(guests.fileId, input.fileId))
        await mark(tx, eq(links.fileId, input.fileId))
        break
      }
      case 'disconnect':
        await mark(tx, and(eq(links.fileId, input.fileId), eq(links.sessionId, actor.sessionId)))
        break
      case 'share': {
        if (!isManager((await documentAccess(tx, actor, input.fileId)).role)) denied()
        const token = secret()
        const [pass] = await tx
          .insert(guests)
          .values({
            fileId: input.fileId,
            digest: digest(token),
            expiresAt: deadline(input.hours),
          })
          .returning()
        return { id: pass!.id, url: origin + '/guest#' + token }
      }
      case 'unshare': {
        const [pass] = await tx.select().from(guests).where(eq(guests.id, input.id))
        if (!pass || !isManager((await documentAccess(tx, actor, pass.fileId)).role)) denied()
        await tx.update(guests).set({ revokedAt: new Date() }).where(eq(guests.id, input.id))
        await mark(tx, eq(links.guestId, input.id))
        break
      }
      default:
        throw new Failure(400, 'errors.command')
    }
    return { ok: true }
  })
}
