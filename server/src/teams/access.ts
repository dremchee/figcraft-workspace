import type { ErrorKey } from '@workspace/shared/i18n'
import { and, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm'
import { type Catalog, type ProjectRole } from '@workspace/shared'
import { locked, type Tx } from '../db/index.ts'
import {
  documents,
  fileGrants,
  grants,
  guests,
  invitations,
  links,
  members,
  projects,
  recent,
  session,
  teams,
  user,
} from '../db/schema.ts'
import { refreshThumbnail } from '../documents/refresh.ts'
import { loadThumbnail, cardRevision } from '../documents/thumbnails.ts'
import { fileAccess, projectAccess } from '../projects/access.ts'

export class Failure extends Error {
  readonly status: number
  readonly code: ErrorKey
  constructor(status: number, code: ErrorKey) {
    super(code)
    this.status = status
    this.code = code
  }
}
export function denied(): never {
  throw new Failure(403, 'errors.accessDenied')
}
export function missing(): never {
  throw new Failure(404, 'errors.missing')
}

export interface Actor {
  workspaceAdmin?: boolean
  userId: string
  sessionId: string
  email: string
  name: string
}
export async function active(tx: Tx, actor: Actor) {
  const [row] = await tx
    .select({ workspaceAdmin: user.workspaceAdmin })
    .from(session)
    .innerJoin(user, eq(user.id, session.userId))
    .where(
      and(
        eq(session.id, actor.sessionId),
        eq(session.userId, actor.userId),
        gt(session.expiresAt, new Date()),
        eq(user.suspended, false),
      ),
    )
  actor.workspaceAdmin = row?.workspaceAdmin ?? false
  return !!row
}
export function authorized<T>(actor: Actor, action: (tx: Tx) => Promise<T>) {
  return locked(async tx => {
    if (!(await active(tx, actor))) throw new Failure(401, 'errors.session')
    return action(tx)
  })
}
export async function manager(tx: Tx, actor: Actor, teamId: string) {
  const [row] = await tx
    .select({ id: teams.id, name: teams.name, ownerId: teams.ownerId })
    .from(teams)
    .leftJoin(members, and(eq(members.teamId, teams.id), eq(members.userId, actor.userId)))
    .where(
      and(
        eq(teams.id, teamId),
        actor.workspaceAdmin ? undefined : or(eq(teams.ownerId, actor.userId), eq(members.admin, true)),
      ),
    )
  return row ?? denied()
}

function projectRows(tx: Tx, actor: Actor) {
  return tx
    .select({
      id: projects.id,
      name: projects.name,
      color: projects.color,
      teamId: projects.teamId,
      ownerId: teams.ownerId,
      admin: members.admin,
      role: grants.role,
    })
    .from(projects)
    .innerJoin(teams, eq(teams.id, projects.teamId))
    .leftJoin(members, and(eq(members.teamId, teams.id), eq(members.userId, actor.userId)))
    .leftJoin(grants, and(eq(grants.projectId, projects.id), eq(grants.userId, members.userId)))
}

function roleOf(actor: Actor, row: { ownerId: string; admin: boolean | null; role: ProjectRole | null }) {
  return projectAccess(row.ownerId === actor.userId, row.role, !!actor.workspaceAdmin || !!row.admin)
}

export async function permission(tx: Tx, actor: Actor, projectId: string) {
  const [row] = await projectRows(tx, actor).where(eq(projects.id, projectId))
  if (!row) return missing()
  const role = roleOf(actor, row)
  if (!role) return missing()
  return { teamId: row.teamId, projectId, role }
}

// File grants are joined through team membership, including for direct links.
export async function documentAccess(tx: Tx, actor: Actor, fileId: string) {
  const [row] = await tx
    .select({
      projectId: projects.id,
      teamId: teams.id,
      ownerId: teams.ownerId,
      admin: members.admin,
      role: grants.role,
      override: fileGrants.role,
      explicit: fileGrants.fileId,
      path: documents.thumbnailPath,
      name: documents.name,
      team: teams.name,
      project: projects.name,
    })
    .from(documents)
    .innerJoin(projects, eq(projects.id, documents.projectId))
    .innerJoin(teams, eq(teams.id, projects.teamId))
    .leftJoin(members, and(eq(members.teamId, teams.id), eq(members.userId, actor.userId)))
    .leftJoin(grants, and(eq(grants.projectId, projects.id), eq(grants.userId, members.userId)))
    .leftJoin(fileGrants, and(eq(fileGrants.fileId, documents.id), eq(fileGrants.userId, members.userId)))
    .where(eq(documents.id, fileId))
  if (!row) return missing()
  const role = fileAccess(roleOf(actor, row), row.explicit ? row.override : undefined)
  if (!role) return missing()
  return { ...row, role }
}

function thumbnailUrl(id: string, path: string | null) {
  if (!path) return null
  const revision = cardRevision(path)
  return '/api/workspace?thumbnail=' + encodeURIComponent(id) + (revision === null ? '' : '&card=1&v=' + revision)
}

async function authorizedPath(actor: Actor, fileId: string) {
  if (!/^[a-f0-9]{16}$/.test(fileId)) return missing()
  return authorized(actor, async tx => (await documentAccess(tx, actor, fileId)).path)
}

export async function thumbnail(actor: Actor, fileId: string, refresh: boolean) {
  const path = await authorizedPath(actor, fileId)
  if (refresh) {
    await refreshThumbnail(fileId)
    return { thumbnail: thumbnailUrl(fileId, await authorizedPath(actor, fileId)) }
  }
  if (!path) return missing()
  const image = await loadThumbnail(fileId, path)
  if (!image) return missing()
  return new Response(image.bytes, {
    headers: {
      'Content-Type': image.mime,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

export function catalog(actor: Actor): Promise<Catalog> {
  return authorized(actor, async tx => {
    const uid = actor.userId
    const list = await tx
      .select({ id: teams.id, name: teams.name, ownerId: teams.ownerId, admin: members.admin })
      .from(teams)
      .leftJoin(members, and(eq(teams.id, members.teamId), eq(members.userId, uid)))
      .where(actor.workspaceAdmin ? undefined : or(eq(teams.ownerId, uid), eq(members.userId, uid)))
      .orderBy(teams.createdAt)
    const direct = tx
      .select({ id: documents.projectId })
      .from(fileGrants)
      .innerJoin(documents, eq(documents.id, fileGrants.fileId))
      .where(and(eq(fileGrants.userId, uid), sql`${fileGrants.role} is not null`))
    const allowed = await projectRows(tx, actor)
      .where(
        actor.workspaceAdmin
          ? undefined
          : or(
              eq(teams.ownerId, uid),
              eq(members.admin, true),
              sql`${grants.role} is not null`,
              and(eq(members.userId, uid), inArray(projects.id, direct)),
            ),
      )
      .orderBy(projects.createdAt)
    const roles = new Map(allowed.map(p => [p.id, roleOf(actor, p)]))
    const managed = list.filter(t => actor.workspaceAdmin || t.ownerId === uid || t.admin).map(t => t.id)
    const adminProjects = allowed.filter(p => actor.workspaceAdmin || p.ownerId === uid || p.admin).map(p => p.id)
    const docs = await tx
      .select({ doc: documents, openedAt: recent.openedAt, explicit: fileGrants.fileId, override: fileGrants.role })
      .from(documents)
      .leftJoin(recent, and(eq(recent.fileId, documents.id), eq(recent.userId, uid)))
      .leftJoin(fileGrants, and(eq(fileGrants.fileId, documents.id), eq(fileGrants.userId, uid)))
      .where(
        inArray(
          documents.projectId,
          allowed.map(p => p.id),
        ),
      )
      .orderBy(sql`${documents.importedAt} desc`)
    const people = await tx
      .select({ id: user.id, name: user.name, email: user.email, teamId: members.teamId, admin: members.admin })
      .from(members)
      .innerJoin(user, eq(user.id, members.userId))
      .where(inArray(members.teamId, managed))
    const owners = await tx
      .select({ id: user.id, name: user.name, email: user.email, teamId: teams.id })
      .from(teams)
      .innerJoin(user, eq(user.id, teams.ownerId))
      .where(inArray(teams.id, managed))
    const overrides = await tx
      .select({ userId: fileGrants.userId, fileId: fileGrants.fileId, role: fileGrants.role })
      .from(fileGrants)
      .innerJoin(documents, eq(fileGrants.fileId, documents.id))
      .where(inArray(documents.projectId, adminProjects))
    const invites = await tx
      .select({
        id: invitations.id,
        email: invitations.email,
        role: invitations.role,
        projectId: invitations.projectId,
        expiresAt: invitations.expiresAt,
      })
      .from(invitations)
      .where(
        and(
          inArray(invitations.projectId, adminProjects),
          isNull(invitations.usedAt),
          isNull(invitations.revokedAt),
          gt(invitations.expiresAt, new Date()),
        ),
      )
    const passes = await tx
      .select({ id: guests.id, fileId: guests.fileId, expiresAt: guests.expiresAt })
      .from(guests)
      .innerJoin(documents, eq(guests.fileId, documents.id))
      .where(
        and(inArray(documents.projectId, adminProjects), isNull(guests.revokedAt), gt(guests.expiresAt, new Date())),
      )
    const pending = await tx
      .select({ team: projects.teamId, count: sql<number>`count(*)::int` })
      .from(links)
      .innerJoin(documents, eq(documents.id, links.fileId))
      .innerJoin(projects, eq(projects.id, documents.projectId))
      .where(and(inArray(projects.teamId, managed), eq(links.pending, true)))
      .groupBy(projects.teamId)
    return {
      user: { id: uid, name: actor.name, email: actor.email, workspaceAdmin: !!actor.workspaceAdmin },
      teams: list.map(t => ({
        id: t.id,
        name: t.name,
        owner: t.ownerId === uid,
        admin: !!t.admin || (!!actor.workspaceAdmin && t.ownerId !== uid),
        pending: pending.find(p => p.team === t.id)?.count || 0,
      })),
      projects: allowed.map(p => ({
        id: p.id,
        teamId: p.teamId,
        name: p.name,
        color: p.color,
        role: roles.get(p.id) ?? null,
      })),
      documents: docs.flatMap(({ doc, openedAt, explicit, override }) => {
        const role = fileAccess(roles.get(doc.projectId) ?? null, explicit ? override : undefined)
        if (!role) return []
        return [
          {
            role,
            id: doc.id,
            projectId: doc.projectId,
            name: doc.name,
            bytes: doc.bytes,
            thumbnail: thumbnailUrl(doc.id, doc.thumbnailPath),
            importedAt: doc.importedAt.toISOString(),
            openedAt: openedAt?.toISOString() ?? null,
          },
        ]
      }),
      members: [
        ...owners.map(p => ({ ...p, owner: true, admin: false })),
        ...people.map(p => ({ ...p, owner: false })),
      ],
      fileGrants: overrides,
      grants: await tx.select().from(grants).where(inArray(grants.projectId, adminProjects)),
      invitations: invites.map(i => ({ ...i, expiresAt: i.expiresAt.toISOString() })),
      guests: passes.map(i => ({ ...i, expiresAt: i.expiresAt.toISOString() })),
    }
  })
}
