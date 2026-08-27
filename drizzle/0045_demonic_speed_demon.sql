CREATE TABLE `article_agent_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`article_id` text NOT NULL,
	`phase` text NOT NULL,
	`status` text DEFAULT 'running' NOT NULL,
	`credits_estimated` integer DEFAULT 0 NOT NULL,
	`credits_spent` integer DEFAULT 0 NOT NULL,
	`model` text,
	`created_at` text DEFAULT (current_timestamp) NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `article_agent_runs_article_created_idx` ON `article_agent_runs` (`article_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `article_research_findings` (
	`article_id` text NOT NULL,
	`kind` text NOT NULL,
	`value` text NOT NULL,
	`created_at` text DEFAULT (current_timestamp) NOT NULL,
	PRIMARY KEY(`article_id`, `kind`, `value`),
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
