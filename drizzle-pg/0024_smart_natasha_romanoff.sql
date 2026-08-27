CREATE TABLE "article_edit_proposals" (
	"id" text PRIMARY KEY NOT NULL,
	"article_id" text NOT NULL,
	"find_text" text NOT NULL,
	"replace_text" text NOT NULL,
	"reason" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" text DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') NOT NULL,
	"resolved_at" text
);
--> statement-breakpoint
ALTER TABLE "article_edit_proposals" ADD CONSTRAINT "article_edit_proposals_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "article_edit_proposals_article_status_idx" ON "article_edit_proposals" USING btree ("article_id","status");