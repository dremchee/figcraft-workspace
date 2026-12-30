import { notificationKinds } from '@workspace/shared'
import { sql } from 'drizzle-orm'
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

const id = () => uuid().defaultRandom().primaryKey()
const time = () => timestamp({ withTimezone: true })
const created = () => time().defaultNow().notNull()
const audit = () => ({ createdAt: created(), updatedAt: created() })
const userId = () =>
  text()
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' })

// Better Auth core tables.
export const user = pgTable('user', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  workspaceAdmin: boolean().default(false).notNull(),
  suspended: boolean().default(false).notNull(),
  emailVerified: boolean().default(false).notNull(),
  image: text(),
  ...audit(),
})
export const session = pgTable(
  'session',
  {
    id: text().primaryKey(),
    userId: userId(),
    token: text().notNull().unique(),
    expiresAt: time().notNull(),
    ipAddress: text(),
    userAgent: text(),
    ...audit(),
  },
  t => [index().on(t.userId)],
)
export const account = pgTable(
  'account',
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: userId(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    scope: text(),
    accessTokenExpiresAt: time(),
    refreshTokenExpiresAt: time(),
    password: text(),
    ...audit(),
  },
  t => [index().on(t.userId), uniqueIndex().on(t.providerId, t.accountId)],
)
export const verification = pgTable(
  'verification',
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: time().notNull(),
    ...audit(),
  },
  t => [index().on(t.identifier)],
)

export const role = pgEnum('project_role', ['editor', 'commenter', 'viewer'])
export const teams = pgTable(
  'teams',
  {
    id: id(),
    name: text().notNull(),
    ownerId: text()
      .notNull()
      .references(() => user.id),
    createdAt: created(),
  },
  t => [index().on(t.ownerId)],
)
const teamId = () =>
  uuid()
    .notNull()
    .references(() => teams.id)
export const members = pgTable(
  'members',
  {
    teamId: teamId(),
    userId: userId(),
    admin: boolean().default(false).notNull(),
  },
  t => [primaryKey({ columns: [t.teamId, t.userId] }), index().on(t.userId)],
)
export const projects = pgTable(
  'projects',
  {
    id: id(),
    teamId: teamId(),
    name: text().notNull(),
    color: integer().notNull().default(6),
    createdAt: created(),
  },
  t => [uniqueIndex('project_name').on(t.teamId, sql`lower(${t.name})`)],
)
const projectId = () =>
  uuid()
    .notNull()
    .references(() => projects.id)
export const grants = pgTable(
  'grants',
  {
    userId: userId(),
    projectId: projectId(),
    role: role().notNull(),
  },
  t => [primaryKey({ columns: [t.projectId, t.userId] }), index().on(t.userId)],
)
export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    userId: userId(),
    kind: text({ enum: notificationKinds }).notNull(),
    team: text().notNull(),
    project: text(),
    projectId: uuid().references(() => projects.id, { onDelete: 'set null' }),
    fileId: text(),
    design: text(),
    member: text(),
    role: role(),
    createdAt: created(),
    readAt: time(),
  },
  t => [index().on(t.userId, t.createdAt, t.id)],
)
export const invitations = pgTable(
  'invitations',
  {
    id: id(),
    projectId: projectId(),
    email: text().notNull(),
    role: role().notNull(),
    digest: text().notNull().unique(),
    expiresAt: time().notNull(),
    usedAt: time(),
    revokedAt: time(),
  },
  t => [index().on(t.projectId)],
)
export const documents = pgTable(
  'documents',
  {
    id: text().primaryKey(),
    projectId: projectId(),
    name: text().notNull(),
    importedAt: created(),
    bytes: integer(),
    thumbnailPath: text('thumbnail'),
    fingerprint: text(),
  },
  t => [
    uniqueIndex('design_name').on(t.projectId, sql`lower(${t.name})`),
    uniqueIndex('design_content').on(t.projectId, t.fingerprint),
  ],
)
const fileId = () =>
  text()
    .notNull()
    .references(() => documents.id)
// A missing row inherits the project role. A row with a null role blocks this file.
export const fileGrants = pgTable(
  'file_grants',
  {
    fileId: fileId(),
    userId: userId(),
    role: role(),
  },
  t => [primaryKey({ columns: [t.fileId, t.userId] }), index().on(t.userId)],
)
export const recent = pgTable(
  'recent',
  {
    userId: userId(),
    fileId: fileId(),
    openedAt: created(),
  },
  t => [primaryKey({ columns: [t.userId, t.fileId] })],
)
export const guests = pgTable(
  'guest_passes',
  {
    id: id(),
    fileId: fileId(),
    digest: text().notNull().unique(),
    expiresAt: time().notNull(),
    revokedAt: time(),
  },
  t => [index().on(t.fileId)],
)
// Keep link IDs after logout or removal until FigCraft confirms revocation.
export const links = pgTable(
  'issued_links',
  {
    id: text().primaryKey(),
    fileId: fileId(),
    userId: text(),
    sessionId: text(),
    guestId: uuid().references(() => guests.id),
    access: text().notNull(),
    expiresAt: time().notNull(),
    pending: boolean().notNull().default(false),
  },
  t => [index().on(t.fileId), index().on(t.sessionId), index().on(t.guestId)],
)
export const setup = pgTable('setup', { key: text().primaryKey(), createdAt: created() })
export type DocumentRow = typeof documents.$inferSelect
export type LinkRow = typeof links.$inferInsert
