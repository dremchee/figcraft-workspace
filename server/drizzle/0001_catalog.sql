CREATE TABLE "recent" (
	"userId" text NOT NULL,
	"fileId" text NOT NULL,
	"openedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recent_userId_fileId_pk" PRIMARY KEY("userId","fileId")
);
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "bytes" integer;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "color" integer DEFAULT 6 NOT NULL;--> statement-breakpoint
ALTER TABLE "recent" ADD CONSTRAINT "recent_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recent" ADD CONSTRAINT "recent_fileId_documents_id_fk" FOREIGN KEY ("fileId") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;