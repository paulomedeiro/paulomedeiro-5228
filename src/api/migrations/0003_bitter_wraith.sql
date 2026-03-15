CREATE TABLE `fake_news` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`content` text NOT NULL,
	`summary` text,
	`platform` text NOT NULL,
	`source_url` text,
	`source_name` text,
	`source_author` text,
	`source_profile_url` text,
	`category` text DEFAULT 'DESINFORMACAO' NOT NULL,
	`severity` text DEFAULT 'MEDIA' NOT NULL,
	`status` text DEFAULT 'MONITORANDO' NOT NULL,
	`fact_check_url` text,
	`fact_check_org` text,
	`fact_check_summary` text,
	`debunk_text` text,
	`reach` integer DEFAULT 0,
	`engagement` integer DEFAULT 0,
	`views` integer DEFAULT 0,
	`shares` integer DEFAULT 0,
	`likes` integer DEFAULT 0,
	`comments` integer DEFAULT 0,
	`virality_index` real DEFAULT 0,
	`detected_at` integer DEFAULT (unixepoch()) NOT NULL,
	`published_at` integer,
	`first_seen_at` integer,
	`last_updated_metrics_at` integer,
	`jurisdiction_id` text,
	`ai_analysis` text,
	`ai_generated_at` integer,
	`ai_risk_score` real,
	`tags` text,
	`notes` text,
	`reported_by_user_id` text,
	`assigned_to_user_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`jurisdiction_id`) REFERENCES `jurisdiction`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reported_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_to_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_fn_platform` ON `fake_news` (`platform`);--> statement-breakpoint
CREATE INDEX `idx_fn_status` ON `fake_news` (`status`);--> statement-breakpoint
CREATE INDEX `idx_fn_severity` ON `fake_news` (`severity`);--> statement-breakpoint
CREATE INDEX `idx_fn_detected` ON `fake_news` (`detected_at`);--> statement-breakpoint
CREATE INDEX `idx_fn_virality` ON `fake_news` (`virality_index`);--> statement-breakpoint
CREATE TABLE `fake_news_candidate` (
	`id` text PRIMARY KEY NOT NULL,
	`fake_news_id` text NOT NULL,
	`candidacy_id` text,
	`person_id` text,
	`candidate_name` text NOT NULL,
	`party_acronym` text,
	`party_color_hex` text,
	`role` text DEFAULT 'PUBLICOU' NOT NULL,
	`evidence_url` text,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`fake_news_id`) REFERENCES `fake_news`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`candidacy_id`) REFERENCES `candidacy`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_fn_candidate_fk` ON `fake_news_candidate` (`fake_news_id`);--> statement-breakpoint
CREATE TABLE `fake_news_entity` (
	`id` text PRIMARY KEY NOT NULL,
	`fake_news_id` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_name` text NOT NULL,
	`entity_description` text,
	`person_id` text,
	`party_id` text,
	`role` text DEFAULT 'MENCIONADO' NOT NULL,
	`sentiment` text DEFAULT 'NEUTRO',
	`excerpt_text` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`fake_news_id`) REFERENCES `fake_news`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`party_id`) REFERENCES `party`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_fn_entity_fk` ON `fake_news_entity` (`fake_news_id`);--> statement-breakpoint
CREATE INDEX `idx_fn_entity_type` ON `fake_news_entity` (`entity_type`);--> statement-breakpoint
CREATE TABLE `fake_news_media` (
	`id` text PRIMARY KEY NOT NULL,
	`fake_news_id` text NOT NULL,
	`media_type` text NOT NULL,
	`url` text NOT NULL,
	`thumbnail_url` text,
	`caption` text,
	`duration` integer,
	`file_size_kb` integer,
	`mime_type` text,
	`is_original` integer DEFAULT true,
	`order_index` integer DEFAULT 0,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`fake_news_id`) REFERENCES `fake_news`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_fn_media_fk` ON `fake_news_media` (`fake_news_id`);--> statement-breakpoint
CREATE TABLE `fake_news_status_history` (
	`id` text PRIMARY KEY NOT NULL,
	`fake_news_id` text NOT NULL,
	`from_status` text,
	`to_status` text NOT NULL,
	`changed_by_user_id` text,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`fake_news_id`) REFERENCES `fake_news`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`changed_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_fn_history_fk` ON `fake_news_status_history` (`fake_news_id`);