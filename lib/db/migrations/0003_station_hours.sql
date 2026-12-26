-- Additive opening-hours columns. Existing station and price history rows stay intact.
ALTER TABLE stations ADD COLUMN openingHours TEXT;
ALTER TABLE stations ADD COLUMN is24Hours INTEGER;
