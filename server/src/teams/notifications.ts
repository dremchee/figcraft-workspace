import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { isManager, type NotificationFeed } from '@workspace/shared'
import { db, type Tx } from '../db/index.ts'
import { documents, fileGrants, grants, members, notifications as n, projects, teams, user } from '../db/schema.ts'
import { fileAccess, projectAccess } from '../projects/access.ts'
import { authorized, type Actor } from './access.ts'

const newest = [desc(n.createdAt), desc(n.id)]

// Called in the same transaction as the event. Keep a bounded inbox per account.
export async function notify(tx: Tx, entry: typeof n.$inferInsert) {
  await tx.insert(n).values(entry)
  const older = tx
    .select({ id: n.id })
    .from(n)
    .where(eq(n.userId, entry.userId))
    .orderBy(...newest)
    .offset(100)
  await tx.delete(n).where(inArray(n.id, older))
}

export async function inbox(actor: Actor, details: boolean): Promise<NotificationFeed> {
  const { userId } = actor
  if (!details) {
    const [row] = await db
      .select({ unread: sql<number>`count(*)::int` })
      .from(n)
      .where(and(eq(n.userId, userId), isNull(n.readAt)))
    return { userId, unread: row!.unread }
  }
  // Names are historical. Only return a destination for projects still accessible.
  const rows = await db
    .select({
      item: n,
      ownerId: teams.ownerId,
      granted: grants.role,
      workspaceAdmin: user.workspaceAdmin,
      admin: members.admin,
      file: documents.id,
      explicit: fileGrants.fileId,
      override: fileGrants.role,
    })
    .from(n)
    .innerJoin(user, eq(user.id, n.userId))
    .leftJoin(projects, eq(n.projectId, projects.id))
    .leftJoin(teams, eq(teams.id, projects.teamId))
    .leftJoin(members, and(eq(members.teamId, teams.id), eq(members.userId, userId)))
    .leftJoin(grants, and(eq(grants.projectId, projects.id), eq(grants.userId, members.userId)))
    .leftJoin(documents, and(eq(documents.id, n.fileId), eq(documents.projectId, n.projectId)))
    .leftJoin(fileGrants, and(eq(fileGrants.userId, members.userId), eq(fileGrants.fileId, documents.id)))
    .where(eq(n.userId, userId))
    .orderBy(...newest)
    .limit(100)
  const items = rows.map(({ item, ownerId, granted, admin, workspaceAdmin, file, explicit, override }) => {
    const role = projectAccess(ownerId === userId, granted, workspaceAdmin || !!admin)
    const allowed = item.fileId
      ? file && fileAccess(role, explicit ? override : undefined)
      : item.kind === 'joined'
        ? isManager(role)
        : role
    return {
      id: item.id,
      kind: item.kind,
      team: item.team,
      project: item.project,
      design: item.design,
      projectId: allowed ? item.projectId : null,
      fileId: allowed ? item.fileId : null,
      member: item.member,
      role: item.role,
      createdAt: item.createdAt.toISOString(),
      read: !!item.readAt,
    }
  })
  return { userId, unread: items.filter(item => !item.read).length, items }
}

export function readNotifications(actor: Actor, ids: string[]) {
  return authorized(actor, async tx => {
    await tx
      .update(n)
      .set({ readAt: new Date() })
      .where(and(eq(n.userId, actor.userId), inArray(n.id, ids), isNull(n.readAt)))
    return { ok: true }
  })
}
