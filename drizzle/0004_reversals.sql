ALTER TABLE `movement` ADD `reverses` integer REFERENCES movement(id);--> statement-breakpoint
CREATE UNIQUE INDEX `movement_reverses_unique` ON `movement` (`reverses`);