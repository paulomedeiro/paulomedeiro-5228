-- =========================================================
-- MÓDULO INFLUENCIADORES — Monitoramento de infrações eleitorais
-- =========================================================

CREATE TABLE `influencer` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `username` text,
  `platform` text NOT NULL DEFAULT 'INSTAGRAM',
  `profile_url` text,
  `profile_image_url` text,
  `bio` text,
  `follower_count` integer,
  `following_count` integer,
  `engagement_rate` real,
  `avg_views` real,
  `avg_likes` real,
  `avg_comments` real,
  `location` text,
  `verified` integer DEFAULT false NOT NULL,
  `risk_score` real DEFAULT 0 NOT NULL,
  `risk_level` text DEFAULT 'BAIXO' NOT NULL,
  `monitoring_status` text DEFAULT 'ATIVO' NOT NULL,
  `linked_candidacy_id` text REFERENCES `candidacy`(`id`) ON DELETE SET NULL,
  `linked_party_id` text REFERENCES `party`(`id`) ON DELETE SET NULL,
  `notes` text,
  `last_scraped_at` integer,
  `created_at` integer DEFAULT (unixepoch()) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_influencer_platform` ON `influencer` (`platform`);
--> statement-breakpoint
CREATE INDEX `idx_influencer_risk_level` ON `influencer` (`risk_level`);
--> statement-breakpoint
CREATE INDEX `idx_influencer_monitoring_status` ON `influencer` (`monitoring_status`);
--> statement-breakpoint
CREATE INDEX `idx_influencer_candidacy` ON `influencer` (`linked_candidacy_id`);

--> statement-breakpoint
CREATE TABLE `influencer_post` (
  `id` text PRIMARY KEY NOT NULL,
  `influencer_id` text NOT NULL REFERENCES `influencer`(`id`) ON DELETE CASCADE,
  `platform` text NOT NULL,
  `post_url` text,
  `external_post_id` text,
  `caption` text,
  `published_at` integer,
  `media_type` text DEFAULT 'IMAGE' NOT NULL,
  `views` integer,
  `likes` integer,
  `comments` integer,
  `shares` integer,
  `reach` integer,
  `engagement_rate` real,
  -- Análise de conteúdo
  `has_political_content` integer DEFAULT false NOT NULL,
  `political_content_score` real DEFAULT 0,
  `is_disguised_ad` integer DEFAULT false NOT NULL,
  `disguised_ad_score` real DEFAULT 0,
  `semantic_similarity_score` real DEFAULT 0,
  `has_disclosure` integer DEFAULT false NOT NULL,
  `disclosure_text` text,
  `is_pre_campaign` integer DEFAULT false NOT NULL,
  -- Classificação jurídica
  `legal_classification` text DEFAULT 'AGUARDANDO' NOT NULL,
  `legal_basis` text,
  `legal_notes` text,
  -- Preservação de prova
  `preserved_at` integer,
  `preserved_hash` text,
  `preserved_snapshot_url` text,
  -- Revisão humana
  `review_status` text DEFAULT 'PENDENTE' NOT NULL,
  `reviewed_by` text,
  `reviewed_at` integer,
  `review_notes` text,
  -- IA
  `ai_analysis` text,
  `ai_analyzed_at` integer,
  `created_at` integer DEFAULT (unixepoch()) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_inf_post_influencer` ON `influencer_post` (`influencer_id`);
--> statement-breakpoint
CREATE INDEX `idx_inf_post_platform` ON `influencer_post` (`platform`);
--> statement-breakpoint
CREATE INDEX `idx_inf_post_legal` ON `influencer_post` (`legal_classification`);
--> statement-breakpoint
CREATE INDEX `idx_inf_post_review` ON `influencer_post` (`review_status`);
--> statement-breakpoint
CREATE INDEX `idx_inf_post_published` ON `influencer_post` (`published_at`);

--> statement-breakpoint
CREATE TABLE `influencer_ad_library` (
  `id` text PRIMARY KEY NOT NULL,
  `influencer_id` text NOT NULL REFERENCES `influencer`(`id`) ON DELETE CASCADE,
  `platform` text NOT NULL,
  `external_ad_id` text,
  `ad_title` text,
  `ad_body` text,
  `ad_image_url` text,
  `advertiser_name` text,
  `sponsor_name` text,
  `start_date` integer,
  `end_date` integer,
  `impressions_low` integer,
  `impressions_high` integer,
  `spend_low` real,
  `spend_high` real,
  `currency` text DEFAULT 'BRL',
  `targeting_age_min` integer,
  `targeting_age_max` integer,
  `targeting_gender` text,
  `targeting_locations` text,
  `topics` text,
  `election_related` integer DEFAULT false NOT NULL,
  `collected_at` integer DEFAULT (unixepoch()) NOT NULL,
  `created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_inf_ad_influencer` ON `influencer_ad_library` (`influencer_id`);
--> statement-breakpoint
CREATE INDEX `idx_inf_ad_platform` ON `influencer_ad_library` (`platform`);
--> statement-breakpoint
CREATE INDEX `idx_inf_ad_election` ON `influencer_ad_library` (`election_related`);

--> statement-breakpoint
CREATE TABLE `influencer_report` (
  `id` text PRIMARY KEY NOT NULL,
  `influencer_id` text NOT NULL REFERENCES `influencer`(`id`) ON DELETE CASCADE,
  `post_id` text REFERENCES `influencer_post`(`id`) ON DELETE SET NULL,
  `report_type` text DEFAULT 'REPRESENTACAO_TSE' NOT NULL,
  `report_title` text NOT NULL,
  `report_body` text NOT NULL DEFAULT '',
  `legal_basis` text,
  `evidence_hash` text,
  `attachments` text DEFAULT '[]',
  `status` text DEFAULT 'RASCUNHO' NOT NULL,
  `generated_by` text,
  `generated_at` integer DEFAULT (unixepoch()) NOT NULL,
  `created_at` integer DEFAULT (unixepoch()) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_inf_report_influencer` ON `influencer_report` (`influencer_id`);
--> statement-breakpoint
CREATE INDEX `idx_inf_report_type` ON `influencer_report` (`report_type`);
--> statement-breakpoint
CREATE INDEX `idx_inf_report_status` ON `influencer_report` (`status`);
