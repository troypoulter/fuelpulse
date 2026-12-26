-- Precomputed daily regional price history for instant 30d/90d reads.
-- Runtime chart and verdict queries read this table instead of scanning prices.
CREATE TABLE IF NOT EXISTS price_history_daily (
  regionKey TEXT NOT NULL,
  fuelType TEXT NOT NULL,
  day TEXT NOT NULL,
  min REAL NOT NULL,
  p10 REAL NOT NULL,
  median REAL NOT NULL,
  p90 REAL NOT NULL,
  stationCount INTEGER NOT NULL,
  updatedAt TEXT NOT NULL,
  PRIMARY KEY (regionKey, fuelType, day)
);

CREATE INDEX IF NOT EXISTS price_history_daily_lookup_idx
  ON price_history_daily (regionKey, fuelType, day);

CREATE INDEX IF NOT EXISTS prices_state_fuel_updated_idx
  ON prices (state, fuelType, lastUpdatedUTC);
