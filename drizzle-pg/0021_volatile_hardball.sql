CREATE TABLE "article_target_keywords" (
	"article_id" text NOT NULL,
	"keyword" text NOT NULL,
	"saved_keyword_id" text,
	"is_primary" boolean DEFAULT false NOT NULL,
	CONSTRAINT "article_target_keywords_article_id_keyword_pk" PRIMARY KEY("article_id","keyword")
);
--> statement-breakpoint
CREATE TABLE "articles" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"type" text DEFAULT 'blog' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"title" text DEFAULT 'Untitled' NOT NULL,
	"doc_json" text NOT NULL,
	"body_markdown" text DEFAULT '' NOT NULL,
	"meta_title" text,
	"meta_description" text,
	"published_url" text,
	"word_count" integer DEFAULT 0 NOT NULL,
	"created_at" text DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') NOT NULL,
	"updated_at" text DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') NOT NULL,
	"created_by" text DEFAULT 'user' NOT NULL,
	"updated_by" text DEFAULT 'user' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "article_target_keywords" ADD CONSTRAINT "article_target_keywords_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "article_target_keywords" ADD CONSTRAINT "article_target_keywords_saved_keyword_id_saved_keywords_id_fk" FOREIGN KEY ("saved_keyword_id") REFERENCES "public"."saved_keywords"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "article_target_keywords_primary_idx" ON "article_target_keywords" USING btree ("article_id") WHERE "article_target_keywords"."is_primary";--> statement-breakpoint
CREATE INDEX "articles_project_updated_idx" ON "articles" USING btree ("project_id","updated_at");