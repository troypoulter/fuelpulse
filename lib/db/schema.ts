import { relations, sql } from "drizzle-orm";
import {
  index,
  integer,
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
  },
  (t) => [index("stations_lat_lng_idx").on(t.latitude, t.longitude)],
);

export const stationsRelations = relations(stations, ({ many }) => ({
  prices: many(prices),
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
