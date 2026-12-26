-- Idempotent indexes for FuelPulse search and station pages.
-- Apply once against the live Turso database before or immediately after deploy:
--   turso db shell <database-name> < lib/db/migrations/0001_search_indexes.sql
--
-- Why:
--   Search used a correlated subquery per station:
--     SELECT * FROM prices WHERE stationCode = ? ORDER BY id DESC LIMIT 10
--   The existing unique index is (stationCode, fuelType, lastUpdatedUTC), so SQLite
--   loaded every historical price for that station and sorted them in a temp B-tree.
--   The prices table is ~430MB of history, which made /search and /stations/:id slow.
--
-- These indexes make the remaining history lookups cheap. Application queries now
-- also fetch the latest price per station + fuel type instead of the last 10 rows.

CREATE INDEX IF NOT EXISTS stations_lat_lng_idx
  ON stations (latitude, longitude);

CREATE INDEX IF NOT EXISTS prices_stationCode_id_idx
  ON prices (stationCode, id);
