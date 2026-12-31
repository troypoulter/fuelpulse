CREATE INDEX IF NOT EXISTS prices_state_updated_idx
  ON prices (state, lastUpdatedUTC);

CREATE INDEX IF NOT EXISTS current_prices_state_idx
  ON current_prices (state);

CREATE INDEX IF NOT EXISTS stations_state_active_idx
  ON stations (state, isActive);
