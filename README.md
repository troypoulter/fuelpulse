# Fuel Pulse

Effortlessly locate the most economical fuel prices near you. Streamlined. User-Friendly. Constantly Updated.

![hero_image](public/og.png)

## Features

- Search by suburb, postcode, or your current location
- Filters your nearest fuel stations by location and fuel type
- Displays the cost of a full tank alongside the cost per litre
- List and map views, with a split layout on desktop
- Sort by price or by distance
- Responsive design, working well on all screen sizes
- NSW supported, more states and territories support coming in the future!

## Tech Stack

- [TanStack Start](https://tanstack.com/start) (TanStack Router)
- [TailwindCSS](https://tailwindcss.com/) & [shadcn/ui](https://ui.shadcn.com/)
- [SQLite](https://www.sqlite.org/index.html) hosted via [Turso](https://turso.tech/)
- [DrizzleORM](https://orm.drizzle.team/)
- [Vercel](https://vercel.com/) for hosting and deployment
- [Plausible](https://plausible.io/) for analytics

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
- **Vercel production:** the build runs `npm run db:migrate` automatically before `npm run build` when `VERCEL_ENV=production` and `DATABASE_URL` is set. A failed migration fails the deploy.

Applied migrations are tracked in the `_migrations` table. Migrations are idempotent where possible (for example `CREATE INDEX IF NOT EXISTS` in `0001_search_indexes.sql`).

## Contributing

Contributions are always welcome!

See [CONTRIBUTING.md](CONTRIBUTING.md) for ways to get started.

## Feedback

Feedback is appreciated! Reach out on [Twitter](https://twitter.com/troypoulterr) or submit a new issue!

## License

Licensed under the [MIT license](LICENSE.md).
