# Contributing

First off, thank you for considering to contribute to FuelPulse! I welcome any and all contributions!

Please feel free to raise an issue, start a discussion or reach out to me at [@troypoulterr](https://twitter.com/troypoulterr).

## Development

### Fork this repo

Fork the repository by clicking the fork button in the top-right corner of this page.

### Clone locally

```bash
git clone https://github.com/your-username/fuelpulse.git
```

### Go to project directory

```bash
cd fuelpulse
```

### Install dependencies

```bash
npm install
```

### Setup environment variables

Make a copy of `.env.example` and name it `.env`, so that the `.gitignore` won't commit anything.

For local development, **you won't need to change any values as it will use a sample SQLite database.**

The `AUSTRALIA_*` values are only needed to fetch live data from the NSW Government Fuel API. `QSTASH_*` variables are only required in deployment, where QStash runs the price ingest job.

### Start the server

```bash
npm run dev
```

### Checks

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Pull request flow

Vercel only auto-deploys `main` (production). PR branches do not get a preview on every push, which keeps us inside the Hobby deployment quota.

1. **CI on the PR** — `Node.js CI` (lint, typecheck, build, unit tests) and `E2E` (Playwright on the GitHub runner) run on each push. They do not wait on Vercel.
2. **Manual preview** — After those checks are green, trigger a preview deployment for the PR head (see below). `Preview E2E` does not start until that deployment succeeds.
3. **Preview smoke tests** — When the preview reaches `success`, GitHub’s `deployment_status` event runs `Preview E2E` against the preview URL. You can also re-run it via **Actions → Preview E2E → Run workflow**, passing the preview URL (and optional commit SHA).
4. **Merge** — Merge once required checks pass, including `Preview E2E` if it is enabled for the branch.

### Triggering a preview deployment (maintainers / bot)

Use the [Vercel create deployment API](https://vercel.com/docs/rest-api/deployments/create-a-new-deployment) with a Git source and **no** production `target`, for example:

```json
{
  "name": "fuelpulse",
  "gitSource": {
    "type": "github",
    "org": "troypoulter",
    "repo": "fuelpulse",
    "ref": "<pr-branch>",
    "sha": "<pr-head-sha>"
  }
}
```

Vercel reports the deployment to GitHub as environment `Preview`. When it succeeds, `Preview E2E` picks up `deployment_status.target_url` automatically.

If `Preview E2E` is a required status check, it stays pending until a preview is created and passes; lint, typecheck, build, and runner E2E can still finish first.
