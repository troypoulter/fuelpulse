-- Speed up 90-day history rebuild scans filtered by state + lastUpdatedUTC.
CREATE INDEX IF NOT EXISTS prices_state_updated_idx
  ON prices (state, lastUpdatedUTC);