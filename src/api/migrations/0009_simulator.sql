CREATE TABLE `simulator_session` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`type` text DEFAULT 'CENARIO_ELEITORAL' NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`custom_prompt` text,
	`created_by_user_id` text REFERENCES `user`(`id`) ON DELETE SET NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);

CREATE TABLE `simulator_context` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL REFERENCES `simulator_session`(`id`) ON DELETE CASCADE,
	`context_type` text DEFAULT 'TEXT' NOT NULL,
	`label` text NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`candidate_id` text REFERENCES `candidacy`(`id`) ON DELETE SET NULL,
	`order_index` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);

CREATE TABLE `simulator_result` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL REFERENCES `simulator_session`(`id`) ON DELETE CASCADE,
	`agent_role` text NOT NULL,
	`agent_persona` text,
	`content` text DEFAULT '' NOT NULL,
	`round_index` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);

CREATE INDEX `idx_sim_session_type` ON `simulator_session` (`type`);
CREATE INDEX `idx_sim_session_status` ON `simulator_session` (`status`);
CREATE INDEX `idx_sim_session_user` ON `simulator_session` (`created_by_user_id`);
CREATE INDEX `idx_sim_context_session` ON `simulator_context` (`session_id`);
CREATE INDEX `idx_sim_result_session` ON `simulator_result` (`session_id`);
CREATE INDEX `idx_sim_result_round` ON `simulator_result` (`round_index`);
