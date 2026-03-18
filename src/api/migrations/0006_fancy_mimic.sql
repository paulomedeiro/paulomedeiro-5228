CREATE TABLE `municipality_profile` (
	`id` text PRIMARY KEY NOT NULL,
	`jurisdiction_id` text,
	`ibge_code` text,
	`uf_code` text,
	`population_estimate` integer,
	`electorate_size` integer,
	`mayor_person_id` text,
	`vice_person_id` text,
	`mayor_party_id` text,
	`mayor_party_acronym` text,
	`mayor_party_color_hex` text,
	`mayor_elected_year` integer,
	`mayor_office_running_2026` text,
	`political_spectrum` text,
	`presidential_lead_candidate_name` text,
	`presidential_lead_party_color_hex` text,
	`presidential_lead_pct` real,
	`ai_analysis` text,
	`ai_generated_at` integer,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`jurisdiction_id`) REFERENCES `jurisdiction`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`mayor_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vice_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`mayor_party_id`) REFERENCES `party`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `municipality_profile_ibge_code_unique` ON `municipality_profile` (`ibge_code`);--> statement-breakpoint
CREATE INDEX `idx_mun_profile_ibge` ON `municipality_profile` (`ibge_code`);--> statement-breakpoint
CREATE INDEX `idx_mun_profile_spectrum` ON `municipality_profile` (`political_spectrum`);--> statement-breakpoint
CREATE INDEX `idx_mun_profile_uf` ON `municipality_profile` (`uf_code`);--> statement-breakpoint
CREATE TABLE `politician` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`ibge_code` text,
	`uf_code` text,
	`current_office` text,
	`current_office_code` text,
	`current_party_id` text,
	`current_party_acronym` text,
	`current_party_color_hex` text,
	`office_running_2026` text,
	`political_spectrum` text,
	`bio` text,
	`photo_url` text,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`current_party_id`) REFERENCES `party`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_politician_person` ON `politician` (`person_id`);--> statement-breakpoint
CREATE INDEX `idx_politician_ibge` ON `politician` (`ibge_code`);--> statement-breakpoint
CREATE INDEX `idx_politician_uf` ON `politician` (`uf_code`);--> statement-breakpoint
CREATE TABLE `politician_election_history` (
	`id` text PRIMARY KEY NOT NULL,
	`politician_id` text NOT NULL,
	`election_year` integer NOT NULL,
	`office` text NOT NULL,
	`jurisdiction_name` text,
	`party_acronym` text,
	`party_color_hex` text,
	`votes` integer,
	`total_valid_votes` integer,
	`result_pct` real,
	`round` integer DEFAULT 1,
	`result` text,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`politician_id`) REFERENCES `politician`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_election_hist_politician` ON `politician_election_history` (`politician_id`);--> statement-breakpoint
CREATE INDEX `idx_election_hist_year` ON `politician_election_history` (`election_year`);--> statement-breakpoint
CREATE TABLE `politician_social_media` (
	`id` text PRIMARY KEY NOT NULL,
	`politician_id` text NOT NULL,
	`platform` text NOT NULL,
	`username` text,
	`profile_url` text,
	`followers` integer DEFAULT 0,
	`following_count` integer DEFAULT 0,
	`followers_growth_30d` integer DEFAULT 0,
	`followers_growth_pct` real DEFAULT 0,
	`engagement_rate` real DEFAULT 0,
	`avg_likes` integer DEFAULT 0,
	`avg_comments` integer DEFAULT 0,
	`avg_shares` integer DEFAULT 0,
	`avg_views` integer DEFAULT 0,
	`posts_count` integer DEFAULT 0,
	`last_updated_at` integer DEFAULT (unixepoch()),
	`verified` integer DEFAULT false,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`politician_id`) REFERENCES `politician`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_social_politician` ON `politician_social_media` (`politician_id`);