CREATE TABLE "file_grants" (
	"fileId" text NOT NULL,
	"userId" text NOT NULL,
	"role" "project_role",
	CONSTRAINT "file_grants_fileId_userId_pk" PRIMARY KEY("fileId","userId")
);
--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "fileId" text;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "design" text;--> statement-breakpoint
ALTER TABLE "file_grants" ADD CONSTRAINT "file_grants_fileId_documents_id_fk" FOREIGN KEY ("fileId") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_grants" ADD CONSTRAINT "file_grants_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "file_grants_userId_index" ON "file_grants" USING btree ("userId");