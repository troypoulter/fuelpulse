# FuelPulse

Effortlessly locate the most economical fuel prices near you. Streamlined. User-Friendly. Constantly Updated.

![hero_image](public/og.png)

## Features

- Search by suburb, postcode, or your current location
- Filters your nearest fuel stations by location and fuel type
- Displays the cost of a full tank alongside the cost per litre
- List and map views, with a split layout on desktop
- Sort by price, distance, or Best net savings after the drive
- True Price discounts, brand / Open now / 24h filters, and higher-octane upgrade hints
- 30/90-day price cycle, Hike Watch, WA tomorrow prices, and statewide Spotlight
- Local watchlist alerts for favourite stations, with no account required
- Responsive design, working well on all screen sizes
- Map-first home with clustered MapLibre pins, official local brand logos, a station detail bottom sheet, and an installable PWA
- Live coverage for NSW, ACT, Tasmania, Western Australia, Queensland and South Australia, with Victoria and the NT ready to enable when their feeds are wired
- Provider ingest via `POST /api/ingest?provider=nsw_tas|wa|vic|qld|sa|all` (`qld_sa_nt` is accepted as a legacy alias for `qld`)

## Tech Stack

- [TanStack Start](https://tanstack.com/start) (TanStack Router)
- [TailwindCSS](https://tailwindcss.com/) & [shadcn/ui](https://ui.shadcn.com/)
- [SQLite](https://www.sqlite.org/index.html) hosted via [Turso](https://turso.tech/)
- [DrizzleORM](https://orm.drizzle.team/)
- [Vercel](https://vercel.com/) for hosting and deployment
- [PostHog](https://posthog.com/) for analytics

## Search query performance

`/search` and `/stations/:id` used to load price history with a correlated subquery:

```sql
SELECT * FROM prices
WHERE stationCode = ?
ORDER BY id DESC
LIMIT 10
```

The only supporting index was `(stationCode, fuelType, lastUpdatedUTC)`, so SQLite gathered every historical row for that station and sorted it in a temp B-tree. The live Turso database is about 430MB of price history, which made those pages slow.

The app now:

1. Restricts stations with a latitude/longitude bounding box, then applies Haversine in process
2. Loads the latest price per station and fuel type instead of the last 10 history rows
3. Counts stations with `COUNT(*)` instead of selecting the whole `stations` table

## Database migrations

Schema changes and performance indexes live as SQL files under `lib/db/migrations/`. Add a new file with a zero-padded prefix (for example `0002_add_column.sql`); files run in sorted order.

- **Local / preview / CI:** run `npm run db:migrate` when you want to apply migrations to your own database (`DATABASE_URL` + optional `DATABASE_AUTH_TOKEN`).
- **Vercel production:** the build runs `npm run db:migrate` automatically before `npm run build` when `VERCEL_ENV=production` and `DATABASE_URL` is set. If Turso is unreachable or BLOCKED, the migrate step exits without recording pending files and the deploy continues. The next production build applies those files after the block lifts. A migration SQL error still fails the deploy.

Applied migrations are tracked in the `_migrations` table. Migrations are idempotent where possible (for example `CREATE INDEX IF NOT EXISTS` in `0001_search_indexes.sql`).

`0002_multi_state.sql` is a zero-loss upgrade: it adds station metadata, backfills `externalId`, and copies the latest historical price per station and fuel type into `current_prices` without deleting any `stations` or `prices` rows. If a single backfill statement times out on the live Turso database, run `npm run db:backfill-current-prices`.

## Ingest schedule

- NSW / ACT stay on the existing QStash webhook (`POST /api/qstash`) plus the daily `POST /api/reconcile-stations` job.
- WA FuelWatch runs at 6:00 AM AWST (`0 22 * * *` UTC) and 2:35 PM AWST (`35 6 * * *` UTC).
- VIC runs every 6 hours and skips until `SERVICE_VIC_CONSUMER_ID` is set.
- QLD runs every 20 minutes via `POST /api/ingest?provider=qld` and skips until `FPDAPI_SUBSCRIBER_TOKEN` is set on Vercel.
- SA runs every 20 minutes via `POST /api/ingest?provider=sa` and skips until `SAFPIS_SUBSCRIBER_TOKEN` is set on Vercel.

Each ingest rebuilds only the affected state rows in `snapshot_cache`, so ETags change surgically.

## Contributing

Contributions are always welcome!

See [CONTRIBUTING.md](CONTRIBUTING.md) for ways to get started.

## Feedback

Feedback is appreciated! Reach out on [Twitter](https://twitter.com/troypoulterr) or submit a new issue!

## License

Licensed under the [MIT license](LICENSE.md).
