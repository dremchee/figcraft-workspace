import { and, eq, inArray, isNull } from 'drizzle-orm'
import type { Command } from '@workspace/shared'
import type { Tx } from '../db/index.ts'
import {
  documents,
  fileGrants,
  grants,
  invitations,
  links,
  members,
  projects,
  session,
  teams,
  user,
} from '../db/schema.ts'
import { denied, documentAccess, manager, missing, permission, type Actor } from './access.ts'
import { mark } from './links.ts'
import { notify } from './notifications.ts'

type Membership = Extract<Command, { action: 'admin' | 'role' | 'remove' | 'transfer' }>

export async function membership(tx: Tx, actor: Actor, input: Membership) {
  const teamId = input.action === 'role' ? (await permission(tx, actor, input.projectId)).teamId : input.teamId
  const team = await manager(tx, actor, teamId)
  const { userId } = input
  const elevated = actor.workspaceAdmin || team.ownerId === actor.userId
  if (userId === team.ownerId || userId === actor.userId) return denied()
  if ((input.action === 'admin' || input.action === 'transfer') && !elevated) return denied()
  const target = and(eq(members.teamId, teamId), eq(members.userId, userId))
  const [person] = await tx
    .select({ email: user.email, admin: members.admin, suspended: user.suspended, workspaceAdmin: user.workspaceAdmin })
    .from(members)
    .innerJoin(user, eq(user.id, members.userId))
    .where(target)
  if (!person) return missing()
  if ((person.workspaceAdmin && input.action !== 'transfer') || (person.admin && !elevated)) return denied()
  const scope = tx
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.teamId, teamId), input.action === 'role' ? eq(projects.id, input.projectId) : undefined))
  const files = tx.select({ id: documents.id }).from(documents).where(inArray(documents.projectId, scope))
  if (input.action === 'admin') {
    if (input.admin === person.admin) return { ok: true }
    await tx.update(members).set({ admin: input.admin }).where(target)
    await notify(tx, { userId, team: team.name, kind: input.admin ? 'promoted' : 'demoted' })
  } else if (input.action === 'transfer') {
    if (person.suspended) return denied()
    await tx.update(teams).set({ ownerId: userId }).where(eq(teams.id, teamId))
    await tx.delete(members).where(target)
    await tx.insert(members).values({ teamId, userId: team.ownerId, admin: true })
    await tx.delete(grants).where(and(eq(grants.userId, userId), inArray(grants.projectId, scope)))
    await tx.delete(fileGrants).where(and(eq(fileGrants.userId, userId), inArray(fileGrants.fileId, files)))
    await notify(tx, { userId, team: team.name, kind: 'ownership' })
  } else {
    if (person.admin && input.action === 'role') return denied()
    const [previous] = await tx
      .delete(grants)
      .where(and(eq(grants.userId, userId), inArray(grants.projectId, scope)))
      .returning({ role: grants.role })
    if (input.action === 'remove' || !input.role) {
      await tx.delete(fileGrants).where(and(eq(fileGrants.userId, userId), inArray(fileGrants.fileId, files)))
    }
    if (input.action === 'remove') {
      await tx.delete(members).where(target)
      await notify(tx, { userId, kind: 'removed', team: team.name })
    } else {
      const { projectId, role } = input
      if (role) await tx.insert(grants).values({ userId, projectId, role })
      if (role !== (previous?.role ?? null)) {
        const [project] = await tx.select({ name: projects.name }).from(projects).where(eq(projects.id, projectId))
        await notify(tx, {
          userId,
          team: team.name,
          project: project!.name,
          projectId: role ? projectId : null,
          role,
          kind: !role ? 'revoked' : previous ? 'changed' : 'granted',
        })
      }
    }
  }
  await tx
    .update(invitations)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(invitations.email, person.email),
        inArray(invitations.projectId, scope),
        isNull(invitations.usedAt),
        isNull(invitations.revokedAt),
      ),
    )
  await mark(tx, and(eq(links.userId, userId), inArray(links.fileId, files)))
  return { ok: true }
}

export async function fileRole(tx: Tx, actor: Actor, input: Extract<Command, { action: 'fileRole' }>) {
  const { userId, fileId, role } = input
  const doc = await documentAccess(tx, actor, fileId)
  await manager(tx, actor, doc.teamId)
  const [person] = await tx
    .select({ admin: members.admin, workspaceAdmin: user.workspaceAdmin, base: grants.role })
    .from(members)
    .innerJoin(user, eq(user.id, members.userId))
    .leftJoin(grants, and(eq(grants.projectId, doc.projectId), eq(grants.userId, userId)))
    .where(and(eq(members.teamId, doc.teamId), eq(members.userId, userId)))
  if (!person || person.admin || person.workspaceAdmin || doc.ownerId === userId) return denied()
  const [old] = await tx
    .delete(fileGrants)
    .where(and(eq(fileGrants.fileId, fileId), eq(fileGrants.userId, userId)))
    .returning({ role: fileGrants.role })
  if (role !== 'inherit') await tx.insert(fileGrants).values({ userId, fileId, role })
  const effective = role === 'inherit' ? person.base : role
  if (effective !== (old ? old.role : person.base)) {
    await mark(tx, and(eq(links.userId, userId), eq(links.fileId, fileId)))
    await notify(tx, {
      userId,
      team: doc.team,
      project: doc.project,
      design: doc.name,
      projectId: effective ? doc.projectId : null,
      fileId: effective ? fileId : null,
      role: effective,
      kind: effective ? 'fileChanged' : 'fileRevoked',
    })
  }
  return { ok: true }
}

export async function suspend(tx: Tx, actor: Actor, userId: string, suspended: boolean) {
  if (!actor.workspaceAdmin || actor.userId === userId) return denied()
  const [target] = await tx
    .update(user)
    .set({ suspended })
    .where(and(eq(user.id, userId), eq(user.workspaceAdmin, false)))
    .returning({ id: user.id })
  if (!target) return missing()
  if (suspended) {
    await tx.delete(session).where(eq(session.userId, userId))
    await mark(tx, eq(links.userId, userId))
  }
  return { ok: true }
}
