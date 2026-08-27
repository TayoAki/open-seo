CREATE TABLE `article_media` (
	`id` text PRIMARY KEY NOT NULL,
	`article_id` text NOT NULL,
	`r2_key` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`alt` text,
	`source` text NOT NULL,
	`prompt` text,
	`created_at` text DEFAULT (current_timestamp) NOT NULL,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `article_media_article_idx` ON `article_media` (`article_id`);