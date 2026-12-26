CREATE TABLE `current_prices` (
	`stationCode` text NOT NULL,
	`fuelType` text NOT NULL,
	`price` real NOT NULL,
	`state` text,
	`lastUpdatedRaw` text,
	`lastUpdatedUTC` text NOT NULL,
	`updatedAt` text DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY(`stationCode`, `fuelType`),
	FOREIGN KEY (`stationCode`) REFERENCES `stations`(`code`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `current_prices_state_idx` ON `current_prices` (`state`);--> statement-breakpoint
CREATE TABLE `prices` (
	`id` integer PRIMARY KEY NOT NULL,
	`stationCode` text NOT NULL,
	`fuelType` text NOT NULL,
	`price` real NOT NULL,
	`state` text,
	`lastUpdatedRaw` text NOT NULL,
	`lastUpdatedUTC` text NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP,
	FOREIGN KEY (`stationCode`) REFERENCES `stations`(`code`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `prices_stationCode_id_idx` ON `prices` (`stationCode`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `prices_stationCode_fuelType_lastUpdatedUTC_unique` ON `prices` (`stationCode`,`fuelType`,`lastUpdatedUTC`);--> statement-breakpoint
CREATE TABLE `snapshot_cache` (
	`key` text PRIMARY KEY NOT NULL,
	`etag` text NOT NULL,
	`stationCount` integer NOT NULL,
	`payloadJson` text NOT NULL,
	`updatedAt` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stations` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`state` text,
	`address` text NOT NULL,
	`code` text NOT NULL,
	`brand` text NOT NULL,
	`latitude` real NOT NULL,
	`longitude` real NOT NULL,
	`createdAt` text DEFAULT CURRENT_TIMESTAMP,
	`source` text DEFAULT 'nsw_fuelcheck' NOT NULL,
	`externalId` text,
	`isActive` integer DEFAULT true NOT NULL,
	`priceDelayHours` integer DEFAULT 0 NOT NULL,
	`openingHours` text,
	`is24Hours` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stations_code_unique` ON `stations` (`code`);--> statement-breakpoint
CREATE INDEX `stations_lat_lng_idx` ON `stations` (`latitude`,`longitude`);--> statement-breakpoint
CREATE INDEX `stations_state_active_idx` ON `stations` (`state`,`isActive`);