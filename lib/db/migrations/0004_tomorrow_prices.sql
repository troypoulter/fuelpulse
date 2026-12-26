-- Locked-in next-day prices for WA FuelWatch (and NT when a provider publishes them).
-- Today's current_prices and historical prices rows stay intact.
CREATE TABLE IF NOT EXISTS tomorrow_prices (
  stationCode TEXT NOT NULL,
  fuelType TEXT NOT NULL,
  price REAL NOT NULL,
  state TEXT,
  effectiveDate TEXT NOT NULL,
  lastUpdatedUTC TEXT NOT NULL,
  updatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (stationCode, fuelType)
);

CREATE INDEX IF NOT EXISTS tomorrow_prices_state_idx ON tomorrow_prices (state);
