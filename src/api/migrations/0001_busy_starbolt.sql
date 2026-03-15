CREATE TABLE `poll_indicator_type` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`label` text NOT NULL,
	`description` text,
	`value_type` text DEFAULT 'PERCENTAGE' NOT NULL,
	`is_per_candidate` integer DEFAULT true NOT NULL,
	`display_order` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `poll_indicator_type_code_unique` ON `poll_indicator_type` (`code`);--> statement-breakpoint
CREATE TABLE `poll_indicator_value` (
	`id` text PRIMARY KEY NOT NULL,
	`poll_scenario_id` text NOT NULL,
	`poll_scenario_candidate_id` text,
	`indicator_type_id` text NOT NULL,
	`value` real NOT NULL,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`poll_scenario_id`) REFERENCES `poll_scenario`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`poll_scenario_candidate_id`) REFERENCES `poll_scenario_candidate`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`indicator_type_id`) REFERENCES `poll_indicator_type`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_indicator_value_scenario` ON `poll_indicator_value` (`poll_scenario_id`);--> statement-breakpoint
CREATE INDEX `idx_indicator_value_candidate` ON `poll_indicator_value` (`poll_scenario_candidate_id`);--> statement-breakpoint
CREATE TABLE `poll_scenario` (
	`id` text PRIMARY KEY NOT NULL,
	`poll_research_id` text NOT NULL,
	`name` text NOT NULL,
	`scenario_type` text DEFAULT 'ESTIMULADO' NOT NULL,
	`description` text,
	`order_index` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`poll_research_id`) REFERENCES `poll_research`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_scenario_poll` ON `poll_scenario` (`poll_research_id`);--> statement-breakpoint
CREATE TABLE `poll_scenario_candidate` (
	`id` text PRIMARY KEY NOT NULL,
	`poll_scenario_id` text NOT NULL,
	`candidacy_id` text,
	`person_id` text,
	`party_id` text,
	`candidate_name` text NOT NULL,
	`party_acronym` text,
	`party_color_hex` text,
	`order_index` integer DEFAULT 0 NOT NULL,
	`tendency` text DEFAULT 'ESTAVEL',
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`poll_scenario_id`) REFERENCES `poll_scenario`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`candidacy_id`) REFERENCES `candidacy`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`party_id`) REFERENCES `party`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_scenario_candidate_scenario` ON `poll_scenario_candidate` (`poll_scenario_id`);