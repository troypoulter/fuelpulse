-- Zero-loss multi-state schema upgrade.
-- Existing stations and prices history rows are preserved in full.
-- New columns are additive; current_prices is backfilled from the latest
-- historical price per (stationCode, fuelType) using MAX(id) so the
-- existing prices_stationCode_id_idx can serve the lookup.

ALTER TABLE stations ADD COLUMN source TEXT NOT NULL DEFAULT 'nsw_fuelcheck';
ALTER TABLE stations ADD COLUMN externalId TEXT;
ALTER TABLE stations ADD COLUMN isActive INTEGER NOT NULL DEFAULT 1;
ALTER TABLE stations ADD COLUMN priceDelayHours INTEGER NOT NULL DEFAULT 0;

UPDATE stations
SET externalId = code
WHERE externalId IS NULL;

CREATE INDEX IF NOT EXISTS stations_state_active_idx
  ON stations (state, isActive);

CREATE TABLE IF NOT EXISTS current_prices (
  stationCode TEXT NOT NULL,
  fuelType TEXT NOT NULL,
  price REAL NOT NULL,
  state TEXT,
  lastUpdatedRaw TEXT,
  lastUpdatedUTC TEXT NOT NULL,
  updatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (stationCode, fuelType),
  FOREIGN KEY (stationCode) REFERENCES stations(code)
);

CREATE INDEX IF NOT EXISTS current_prices_state_idx
  ON current_prices (state);

INSERT OR IGNORE INTO current_prices (
  stationCode,
  fuelType,
  price,
  state,
  lastUpdatedRaw,
  lastUpdatedUTC,
  updatedAt
)
SELECT
  p.stationCode,
  p.fuelType,
  p.price,
  p.state,
  p.lastUpdatedRaw,
  p.lastUpdatedUTC,
  CURRENT_TIMESTAMP
FROM prices p
INNER JOIN (
  SELECT stationCode, fuelType, MAX(id) AS maxId
  FROM prices
  GROUP BY stationCode, fuelType
) latest
  ON p.id = latest.maxId;

CREATE TABLE IF NOT EXISTS snapshot_cache (
  key TEXT PRIMARY KEY NOT NULL,
  etag TEXT NOT NULL,
  stationCount INTEGER NOT NULL,
  payloadJson TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
