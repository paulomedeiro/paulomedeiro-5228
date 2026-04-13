CREATE TABLE `document_template` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`category` text DEFAULT 'GERAL' NOT NULL,
	`description` text,
	`content` text DEFAULT '' NOT NULL,
	`tags` text DEFAULT '[]',
	`is_default` integer DEFAULT false NOT NULL,
	`created_by` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_doc_template_category` ON `document_template` (`category`);--> statement-breakpoint
CREATE INDEX `idx_doc_template_default` ON `document_template` (`is_default`);