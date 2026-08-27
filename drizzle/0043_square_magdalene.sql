CREATE TABLE `article_target_keywords` (
	`article_id` text NOT NULL,
	`keyword` text NOT NULL,
	`saved_keyword_id` text,
	`is_primary` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`article_id`, `keyword`),
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`saved_keyword_id`) REFERENCES `saved_keywords`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `article_target_keywords_primary_idx` ON `article_target_keywords` (`article_id`) WHERE "article_target_keywords"."is_primary";--> statement-breakpoint
CREATE TABLE `articles` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`type` text DEFAULT 'blog' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`title` text DEFAULT 'Untitled' NOT NULL,
	`doc_json` text NOT NULL,
	`body_markdown` text DEFAULT '' NOT NULL,
	`meta_title` text,
	`meta_description` text,
	`published_url` text,
	`word_count` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (current_timestamp) NOT NULL,
	`updated_at` text DEFAULT (current_timestamp) NOT NULL,
	`created_by` text DEFAULT 'user' NOT NULL,
	`updated_by` text DEFAULT 'user' NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `articles_project_updated_idx` ON `articles` (`project_id`,`updated_at`);