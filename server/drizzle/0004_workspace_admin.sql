ALTER TABLE "user" ADD COLUMN "workspaceAdmin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "suspended" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- The first team is created together with the original bootstrap owner.
UPDATE "user" SET "workspaceAdmin" = true
WHERE id = (SELECT "ownerId" FROM teams ORDER BY "createdAt", id LIMIT 1)
  AND EXISTS (SELECT 1 FROM setup WHERE key = 'owner');
