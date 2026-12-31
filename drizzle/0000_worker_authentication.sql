CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`worker_id` integer NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`worker_id`) REFERENCES `worker`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `worker_role` (
	`worker_id` integer NOT NULL,
	`role` text NOT NULL,
	PRIMARY KEY(`worker_id`, `role`),
	FOREIGN KEY (`worker_id`) REFERENCES `worker`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `worker` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`username` text NOT NULL,
	`display_name` text NOT NULL,
	`password_hash` text NOT NULL,
	`active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `worker_username_unique` ON `worker` (lower("username"));