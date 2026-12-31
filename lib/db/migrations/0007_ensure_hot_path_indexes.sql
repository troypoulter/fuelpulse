-- Re-assert the hot-path indexes. Production query 1 reads ~460k rows per
-- call, which matches SCAN prices on a ~460k-row history table. These
-- statements are idempotent if 0002/0006 already created the indexes.
CREATE INDEX IF NOT EXISTS prices_state_updated_idx
  ON prices (state, lastUpdatedUTC);

CREATE INDEX IF NOT EXISTS current_prices_state_idx
  ON current_prices (state);

CREATE INDEX IF NOT EXISTS stations_state_active_idx
  ON stations (state, isActive);
