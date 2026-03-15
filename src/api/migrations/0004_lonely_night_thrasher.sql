CREATE TABLE `user_ai_provider_key` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text NOT NULL,
	`api_key` text NOT NULL,
	`api_key_masked` text,
	`label` text,
	`is_active` integer DEFAULT true NOT NULL,
	`last_tested_at` integer,
	`last_test_status` text DEFAULT 'NAO_TESTADO',
	`last_test_message` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_ai_key_user` ON `user_ai_provider_key` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_ai_key_provider` ON `user_ai_provider_key` (`provider`);