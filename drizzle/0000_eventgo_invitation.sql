CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`public_slug` text NOT NULL,
	`management_token_hash` text NOT NULL,
	`title` text NOT NULL,
	`emoji` text NOT NULL,
	`description` text,
	`location` text,
	`timezone` text NOT NULL,
	`candidate_dates_json` text NOT NULL,
	`daily_start_hour` integer NOT NULL,
	`daily_end_hour` integer NOT NULL,
	`duration_hours` integer NOT NULL,
	`quorum` integer NOT NULL,
	`host_email` text,
	`status` text NOT NULL,
	`locked_start_at` text,
	`locked_end_at` text,
	`eventgo_event_id` text,
	`converted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "events_status_check" CHECK("events"."status" in ('collecting', 'locked'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `events_public_slug_unique` ON `events` (`public_slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `events_management_token_unique` ON `events` (`management_token_hash`);--> statement-breakpoint
CREATE TABLE `invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`guest_identity_hash` text NOT NULL,
	`suggested_name` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invitations_token_unique` ON `invitations` (`token_hash`);--> statement-breakpoint
CREATE TABLE `rate_limit_windows` (
	`bucket` text NOT NULL,
	`key_hash` text NOT NULL,
	`window_start` text NOT NULL,
	`window_end` text NOT NULL,
	`count` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rate_limit_windows_bucket_key_window_unique` ON `rate_limit_windows` (`bucket`,`key_hash`,`window_start`);--> statement-breakpoint
CREATE TABLE `responses` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`guest_identity_hash` text NOT NULL,
	`display_name` text NOT NULL,
	`rsvp` text NOT NULL,
	`available_slot_starts_json` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "responses_rsvp_check" CHECK("responses"."rsvp" in ('in', 'maybe', 'out'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `responses_event_guest_unique` ON `responses` (`event_id`,`guest_identity_hash`);