CREATE TABLE `article_edit_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`article_id` text NOT NULL,
	`find_text` text NOT NULL,
	`replace_text` text NOT NULL,
	`reason` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` text DEFAULT (current_timestamp) NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `article_edit_proposals_article_status_idx` ON `article_edit_proposals` (`article_id`,`status`);