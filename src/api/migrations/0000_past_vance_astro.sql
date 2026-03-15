CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `alert` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`severity` text DEFAULT 'INFO' NOT NULL,
	`category` text NOT NULL,
	`related_entity_type` text,
	`related_entity_id` text,
	`read` integer DEFAULT false NOT NULL,
	`user_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`expires_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_alert_user` ON `alert` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_alert_severity` ON `alert` (`severity`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`user_email` text,
	`action` text NOT NULL,
	`entity` text NOT NULL,
	`entity_id` text,
	`details` text,
	`ip_address` text,
	`user_agent` text,
	`severity` text DEFAULT 'INFO' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_audit_user` ON `audit_log` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_audit_entity` ON `audit_log` (`entity`,`entity_id`);--> statement-breakpoint
CREATE INDEX `idx_audit_created` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE TABLE `campaign_account` (
	`id` text PRIMARY KEY NOT NULL,
	`election_id` text NOT NULL,
	`candidacy_id` text,
	`party_id` text,
	`bank_name` text,
	`agency_number` text,
	`account_number` text,
	`opened_at` text,
	`closed_at` text,
	`status` text DEFAULT 'ABERTA' NOT NULL,
	FOREIGN KEY (`election_id`) REFERENCES `election`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`candidacy_id`) REFERENCES `candidacy`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`party_id`) REFERENCES `party`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `campaign_donation` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_account_id` text NOT NULL,
	`donor_type` text NOT NULL,
	`donor_name` text,
	`amount` real NOT NULL,
	`donated_at` integer DEFAULT (unixepoch()) NOT NULL,
	`in_kind` integer DEFAULT false NOT NULL,
	`receipt_number` text,
	`notes` text,
	FOREIGN KEY (`campaign_account_id`) REFERENCES `campaign_account`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_donation_account` ON `campaign_donation` (`campaign_account_id`);--> statement-breakpoint
CREATE TABLE `campaign_expense` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_account_id` text NOT NULL,
	`expense_type` text NOT NULL,
	`description` text NOT NULL,
	`paid_at` integer,
	`amount` real NOT NULL,
	`document_number` text,
	`notes` text,
	FOREIGN KEY (`campaign_account_id`) REFERENCES `campaign_account`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_expense_account` ON `campaign_expense` (`campaign_account_id`);--> statement-breakpoint
CREATE TABLE `candidacy` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`election_id` text NOT NULL,
	`party_id` text NOT NULL,
	`candidacy_mode` text NOT NULL,
	`candidacy_role` text NOT NULL,
	`ballot_name` text NOT NULL,
	`ballot_number` text,
	`status` text DEFAULT 'RASCUNHO' NOT NULL,
	`incumbent` integer DEFAULT false NOT NULL,
	`total_nominal_votes` integer DEFAULT 0,
	`result_status` text,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`election_id`) REFERENCES `election`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`party_id`) REFERENCES `party`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_candidacy_election` ON `candidacy` (`election_id`);--> statement-breakpoint
CREATE INDEX `idx_candidacy_party` ON `candidacy` (`party_id`);--> statement-breakpoint
CREATE INDEX `idx_candidacy_person` ON `candidacy` (`person_id`);--> statement-breakpoint
CREATE TABLE `coalition` (
	`id` text PRIMARY KEY NOT NULL,
	`election_cycle_id` text NOT NULL,
	`jurisdiction_id` text NOT NULL,
	`office_id` text NOT NULL,
	`name` text NOT NULL,
	`acronym` text,
	`convention_date` text,
	`status` text DEFAULT 'EM_FORMACAO' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`election_cycle_id`) REFERENCES `election_cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`jurisdiction_id`) REFERENCES `jurisdiction`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`office_id`) REFERENCES `office`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `election` (
	`id` text PRIMARY KEY NOT NULL,
	`election_cycle_id` text NOT NULL,
	`jurisdiction_id` text NOT NULL,
	`office_id` text NOT NULL,
	`round_number` integer DEFAULT 1 NOT NULL,
	`seats_total` integer DEFAULT 1 NOT NULL,
	`electorate_total` integer,
	`valid_votes_total` integer,
	`blank_votes_total` integer,
	`null_votes_total` integer,
	`abstentions_total` integer,
	`status` text DEFAULT 'PLANEJADA' NOT NULL,
	FOREIGN KEY (`election_cycle_id`) REFERENCES `election_cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`jurisdiction_id`) REFERENCES `jurisdiction`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`office_id`) REFERENCES `office`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_election_cycle` ON `election` (`election_cycle_id`);--> statement-breakpoint
CREATE INDEX `idx_election_office` ON `election` (`office_id`);--> statement-breakpoint
CREATE TABLE `election_cycle` (
	`id` text PRIMARY KEY NOT NULL,
	`election_year` integer NOT NULL,
	`election_kind` text NOT NULL,
	`first_round_date` text NOT NULL,
	`second_round_date` text,
	`description` text,
	`official_norm_ref` text,
	`status` text DEFAULT 'PLANEJADO' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `election_cycle_election_year_unique` ON `election_cycle` (`election_year`);--> statement-breakpoint
CREATE TABLE `electoral_calendar` (
	`id` text PRIMARY KEY NOT NULL,
	`election_cycle_id` text NOT NULL,
	`event_date` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`category` text NOT NULL,
	`is_deadline` integer DEFAULT false,
	`legal_basis` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`election_cycle_id`) REFERENCES `election_cycle`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_calendar_cycle` ON `electoral_calendar` (`election_cycle_id`);--> statement-breakpoint
CREATE INDEX `idx_calendar_date` ON `electoral_calendar` (`event_date`);--> statement-breakpoint
CREATE TABLE `federation` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`acronym` text NOT NULL,
	`tse_registration_date` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`status` text DEFAULT 'ATIVA' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `federation_acronym_unique` ON `federation` (`acronym`);--> statement-breakpoint
CREATE TABLE `federation_party` (
	`id` text PRIMARY KEY NOT NULL,
	`federation_id` text NOT NULL,
	`party_id` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	FOREIGN KEY (`federation_id`) REFERENCES `federation`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`party_id`) REFERENCES `party`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `jurisdiction` (
	`id` text PRIMARY KEY NOT NULL,
	`parent_id` text,
	`jurisdiction_type_id` text NOT NULL,
	`name` text NOT NULL,
	`short_name` text,
	`uf_code` text,
	`ibge_code` text,
	`tse_code` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`jurisdiction_type_id`) REFERENCES `jurisdiction_type`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `jurisdiction_type` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jurisdiction_type_code_unique` ON `jurisdiction_type` (`code`);--> statement-breakpoint
CREATE TABLE `legal_case` (
	`id` text PRIMARY KEY NOT NULL,
	`election_id` text NOT NULL,
	`candidacy_id` text,
	`party_id` text,
	`case_type` text NOT NULL,
	`case_number` text,
	`court_name` text,
	`filed_at` integer,
	`decided_at` integer,
	`status` text DEFAULT 'ATIVO' NOT NULL,
	`outcome` text,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`election_id`) REFERENCES `election`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`candidacy_id`) REFERENCES `candidacy`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`party_id`) REFERENCES `party`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_legal_election` ON `legal_case` (`election_id`);--> statement-breakpoint
CREATE INDEX `idx_legal_candidacy` ON `legal_case` (`candidacy_id`);--> statement-breakpoint
CREATE TABLE `media_monitor` (
	`id` text PRIMARY KEY NOT NULL,
	`candidacy_id` text,
	`party_id` text,
	`source` text NOT NULL,
	`platform` text NOT NULL,
	`sentiment` text DEFAULT 'NEUTRO',
	`mention_count` integer DEFAULT 0,
	`engagement_score` real DEFAULT 0,
	`monitored_at` integer DEFAULT (unixepoch()) NOT NULL,
	`notes` text,
	FOREIGN KEY (`candidacy_id`) REFERENCES `candidacy`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`party_id`) REFERENCES `party`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_media_candidacy` ON `media_monitor` (`candidacy_id`);--> statement-breakpoint
CREATE INDEX `idx_media_date` ON `media_monitor` (`monitored_at`);--> statement-breakpoint
CREATE TABLE `office` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`branch` text NOT NULL,
	`sphere` text NOT NULL,
	`electoral_system` text NOT NULL,
	`requires_ticket` integer DEFAULT false NOT NULL,
	`ticket_model` text DEFAULT 'NONE' NOT NULL,
	`min_age` integer NOT NULL,
	`allows_second_round` integer DEFAULT false NOT NULL,
	`active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `office_code_unique` ON `office` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `office_name_unique` ON `office` (`name`);--> statement-breakpoint
CREATE TABLE `party` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`acronym` text NOT NULL,
	`electoral_number` text NOT NULL,
	`tse_registration_date` text,
	`status` text DEFAULT 'ATIVO' NOT NULL,
	`color_hex` text DEFAULT '#4B5563',
	`logo_url` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `party_acronym_unique` ON `party` (`acronym`);--> statement-breakpoint
CREATE UNIQUE INDEX `party_electoral_number_unique` ON `party` (`electoral_number`);--> statement-breakpoint
CREATE TABLE `person` (
	`id` text PRIMARY KEY NOT NULL,
	`full_name` text NOT NULL,
	`social_name` text,
	`cpf` text,
	`birth_date` text,
	`sex` text DEFAULT 'NAO_INFORMADO' NOT NULL,
	`email` text,
	`mobile_phone` text,
	`photo_url` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `person_cpf_unique` ON `person` (`cpf`);--> statement-breakpoint
CREATE INDEX `idx_person_name` ON `person` (`full_name`);--> statement-breakpoint
CREATE TABLE `poll_research` (
	`id` text PRIMARY KEY NOT NULL,
	`election_cycle_id` text NOT NULL,
	`jurisdiction_id` text NOT NULL,
	`office_id` text,
	`registration_code` text NOT NULL,
	`institute_name` text NOT NULL,
	`contractor_name` text,
	`registered_at` integer DEFAULT (unixepoch()) NOT NULL,
	`planned_release_at` integer,
	`actual_release_at` integer,
	`sample_size` integer,
	`methodology_summary` text,
	`margin_of_error` real,
	`confidence_level` real,
	`status` text DEFAULT 'REGISTRADA' NOT NULL,
	`scenario_type` text DEFAULT 'ESTIMULADA',
	`round_number` integer DEFAULT 1,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`election_cycle_id`) REFERENCES `election_cycle`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`jurisdiction_id`) REFERENCES `jurisdiction`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`office_id`) REFERENCES `office`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `poll_research_registration_code_unique` ON `poll_research` (`registration_code`);--> statement-breakpoint
CREATE INDEX `idx_poll_cycle` ON `poll_research` (`election_cycle_id`);--> statement-breakpoint
CREATE INDEX `idx_poll_office` ON `poll_research` (`office_id`);--> statement-breakpoint
CREATE INDEX `idx_poll_date` ON `poll_research` (`actual_release_at`);--> statement-breakpoint
CREATE TABLE `poll_result` (
	`id` text PRIMARY KEY NOT NULL,
	`poll_research_id` text NOT NULL,
	`candidacy_id` text,
	`person_id` text,
	`party_id` text,
	`candidate_name` text NOT NULL,
	`percentage` real NOT NULL,
	`raw_count` integer,
	`position` integer,
	`tendency` text DEFAULT 'ESTAVEL',
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`poll_research_id`) REFERENCES `poll_research`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`candidacy_id`) REFERENCES `candidacy`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`party_id`) REFERENCES `party`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_poll_result_poll` ON `poll_result` (`poll_research_id`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	`role` text DEFAULT 'VISUALIZADOR' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`last_login_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch()),
	`updated_at` integer DEFAULT (unixepoch())
);
