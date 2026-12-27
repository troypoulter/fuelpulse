import { relations, sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod";

export const stations = sqliteTable(
  "stations",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull(),
    state: text("state"),
    address: text("address").notNull(),
    code: text("code").notNull().unique(),
    brand: text("brand").notNull(),
    latitude: real("latitude").notNull(),
    longitude: real("longitude").notNull(),
    createdAt: text("createdAt").default(sql`CURRENT_TIMESTAMP`),
    source: text("source").notNull().default("nsw_fuelcheck"),
    externalId: text("externalId"),
    isActive: integer("isActive", { mode: "boolean" }).notNull().default(true),
    priceDelayHours: integer("priceDelayHours").notNull().default(0),
    openingHours: text("openingHours"),
    is24Hours: integer("is24Hours"),
  },
  (t) => [
    index("stations_lat_lng_idx").on(t.latitude, t.longitude),
    index("stations_state_active_idx").on(t.state, t.isActive),
  ],
);

export const stationsRelations = relations(stations, ({ many }) => ({
  prices: many(prices),
  currentPrices: many(currentPrices),
}));

export const insertStationSchema = createInsertSchema(stations);
export const selectStationSchema = createSelectSchema(stations);
export type Station = z.infer<typeof selectStationSchema>;
export type StationWithPricesAndDistance = Station & {
  prices: Price[];
  distance: number;
};

export const prices = sqliteTable(
  "prices",
  {
    id: integer("id").primaryKey(),
    stationCode: text("stationCode")
      .notNull()
      .references(() => stations.code),
    fuelType: text("fuelType").notNull(),
    price: real("price").notNull(),
    state: text("state"),
    lastUpdatedRaw: text("lastUpdatedRaw").notNull(),
    lastUpdatedUTC: text("lastUpdatedUTC").notNull(),
    createdAt: text("createdAt").default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    unique("prices_stationCode_fuelType_lastUpdatedUTC_unique").on(
      t.stationCode,
      t.fuelType,
      t.lastUpdatedUTC,
    ),
    index("prices_stationCode_id_idx").on(t.stationCode, t.id),
    index("prices_state_fuel_updated_idx").on(
      t.state,
      t.fuelType,
      t.lastUpdatedUTC,
    ),
    index("prices_state_updated_idx").on(t.state, t.lastUpdatedUTC),
  ],
);

export const pricesRelations = relations(prices, ({ one }) => ({
  station: one(stations, {
    fields: [prices.stationCode],
    references: [stations.code],
  }),
}));

export const insertPriceSchema = createInsertSchema(prices);
export const selectPriceSchema = createSelectSchema(prices);
export type Price = z.infer<typeof selectPriceSchema>;

export const currentPrices = sqliteTable(
  "current_prices",
  {
    stationCode: text("stationCode")
      .notNull()
      .references(() => stations.code),
    fuelType: text("fuelType").notNull(),
    price: real("price").notNull(),
    state: text("state"),
    lastUpdatedRaw: text("lastUpdatedRaw"),
    lastUpdatedUTC: text("lastUpdatedUTC").notNull(),
    updatedAt: text("updatedAt").default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    primaryKey({ columns: [t.stationCode, t.fuelType] }),
    index("current_prices_state_idx").on(t.state),
  ],
);

export const currentPricesRelations = relations(currentPrices, ({ one }) => ({
  station: one(stations, {
    fields: [currentPrices.stationCode],
    references: [stations.code],
  }),
}));

export const insertCurrentPriceSchema = createInsertSchema(currentPrices);
export const selectCurrentPriceSchema = createSelectSchema(currentPrices);
export type CurrentPrice = z.infer<typeof selectCurrentPriceSchema>;

export const tomorrowPrices = sqliteTable(
  "tomorrow_prices",
  {
    stationCode: text("stationCode")
      .notNull()
      .references(() => stations.code),
    fuelType: text("fuelType").notNull(),
    price: real("price").notNull(),
    state: text("state"),
    effectiveDate: text("effectiveDate").notNull(),
    lastUpdatedUTC: text("lastUpdatedUTC").notNull(),
    updatedAt: text("updatedAt").default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    primaryKey({ columns: [t.stationCode, t.fuelType] }),
    index("tomorrow_prices_state_idx").on(t.state),
  ],
);

export const insertTomorrowPriceSchema = createInsertSchema(tomorrowPrices);
export const selectTomorrowPriceSchema = createSelectSchema(tomorrowPrices);
export type TomorrowPrice = z.infer<typeof selectTomorrowPriceSchema>;

export const priceHistoryDaily = sqliteTable(
  "price_history_daily",
  {
    regionKey: text("regionKey").notNull(),
    fuelType: text("fuelType").notNull(),
    day: text("day").notNull(),
    min: real("min").notNull(),
    p10: real("p10").notNull(),
    median: real("median").notNull(),
    p90: real("p90").notNull(),
    stationCount: integer("stationCount").notNull(),
    updatedAt: text("updatedAt").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.regionKey, t.fuelType, t.day] }),
    index("price_history_daily_lookup_idx").on(t.regionKey, t.fuelType, t.day),
  ],
);

export const insertPriceHistoryDailySchema = createInsertSchema(priceHistoryDaily);
export const selectPriceHistoryDailySchema = createSelectSchema(priceHistoryDaily);
export type PriceHistoryDaily = z.infer<typeof selectPriceHistoryDailySchema>;

export const snapshotCache = sqliteTable("snapshot_cache", {
  key: text("key").primaryKey(),
  etag: text("etag").notNull(),
  stationCount: integer("stationCount").notNull(),
  payloadJson: text("payloadJson").notNull(),
  updatedAt: text("updatedAt").notNull(),
});

export const insertSnapshotCacheSchema = createInsertSchema(snapshotCache);
export const selectSnapshotCacheSchema = createSelectSchema(snapshotCache);
export type SnapshotCacheRow = z.infer<typeof selectSnapshotCacheSchema>;
