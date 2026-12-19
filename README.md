# Formline | Fitness Session Management

Formline is a training workspace for scheduling fitness sessions, managing trainers, and reviewing session history. Admins manage sessions and the trainer directory; viewers have read-only access. The dashboard shows session totals, a status breakdown, and upcoming sessions. The schedule supports search, date and status filters, sorting, and pagination on desktop and mobile.

**Guide:** [Local setup](#run-with-docker) | [Tests](#tests) | [Architecture](#architecture) | [API docs](#rest-api) | [Deploy to Render](#hosted-deployment-on-render) | [Rollback](#rollback)

## Run with Docker

Requires Docker Engine or Docker Desktop with Compose v2. From the monorepo root:

```sh
cp -n backend/.env.example backend/.env
cp -n frontend/.env.example frontend/.env
```

Compose loads both example files as defaults. Optional `.env` files in those directories override them. Keep `API_INTERNAL_URL=http://api:4000` in the frontend container. Compose supplies `DATABASE_URL` to the API and migration job from the PostgreSQL settings. Do not put database credentials in either service env file.

Start the stack and check its status:

```sh
docker compose up -d --build --wait
docker compose ps -a
```

Open <http://localhost:3000>. Compose starts PostgreSQL, runs the one-time `migrate` job, then starts Express and Next.js. An `Exited (0)` status for `migrate` is expected. Only the web port is published, on `127.0.0.1`; the API and database stay on Docker networks. Create an account before signing in. The local database trusts connections on its isolated network; do not use that mode for a shared deployment.

```sh
docker compose exec api node -e "fetch('http://127.0.0.1:4000/health').then(async r => { console.log(await r.text()); process.exitCode = r.ok ? 0 : 1 })"
docker compose down
```

To add local demo sessions covering all statuses, date filters, pagination, and duration limits, run `docker compose exec -T api node backend/src/scripts/seed-demo-sessions.mjs`. Demo sessions are labeled `[Demo]`. Rerunning the command does not overwrite existing sessions.

`down` keeps the named PostgreSQL volume. `down -v` deletes the database. Set `WEB_PORT` if port 3000 is in use.

## Run without Docker

Requires Node.js 24+, pnpm 11.28.1, and PostgreSQL 18. Create a PostgreSQL database and export a `DATABASE_URL` for it. Do not commit a password or a local `.env` file.

```sh
pnpm install --frozen-lockfile
pnpm migrate
pnpm --filter fitness-sessions-api build
AUTH_SECURE_COOKIE=false PORT=4000 pnpm --filter fitness-sessions-api start
```

In a second terminal, run `API_INTERNAL_URL=http://127.0.0.1:4000 pnpm --filter fitness-sessions-web dev`. This overrides the Docker service URL if `frontend/.env` exists. Use `pnpm build` for the production build.

## Tests

Run `pnpm test:unit` for the backend and frontend unit tests without PostgreSQL. For the full suite, set `TEST_DATABASE_URL` to a separate, disposable PostgreSQL database and run `pnpm test`. The API integration tests create and remove a randomly named schema. The frontend suite includes component tests in jsdom and server-side proxy tests in Node.js.

## Seed an admin account

For Docker Compose, set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in your ignored `backend/.env`, then run `docker compose up -d --build --wait`. Compose injects `DATABASE_URL`, and the API seeds the admin after migrations and before listening. Unset both seed variables once the account exists if you no longer want startup seeding.

For a local-only Docker demo, `SEED_ALLOW_INSECURE_LOCAL_PASSWORD=true` allows the specific pair `admin@example.com` / `admin` when `AUTH_SECURE_COOKIE=false`. Do not use this account or flag on a shared or public deployment. Removing the flag does not change the account's stored password.

To seed manually, apply migrations and build the backend first. From the monorepo root, with `DATABASE_URL` set, run:

```sh
printf 'Admin password (12 to 128 characters): '
IFS= read -rs SEED_ADMIN_PASSWORD
printf '\n'
SEED_ADMIN_EMAIL=you@example.com SEED_ADMIN_PASSWORD="$SEED_ADMIN_PASSWORD" \
  pnpm --filter fitness-sessions-api seed
unset SEED_ADMIN_PASSWORD
```

Replace `you@example.com` with your sign-in email. The seed creates an admin account, stores a password hash, and does not reset an existing admin password or promote a viewer. Never commit the seed password.

## Create a workspace account

Formline has no default account unless you configure startup seeding. To create one manually, apply migrations and build the backend, then run the following from the monorepo root with `DATABASE_URL` set. Replace the email address with your own. Use `viewer` instead of `admin` for read-only access.

```sh
printf 'Password (12 or more characters): '
IFS= read -rs FORM_PASSWORD
printf '\n'
printf '%s' "$FORM_PASSWORD" | pnpm --filter fitness-sessions-api exec node src/scripts/create-account.mjs you@example.com admin
unset FORM_PASSWORD
```

For Compose, replace the `pnpm` command in the pipeline with `docker compose exec -T api node backend/src/scripts/create-account.mjs you@example.com admin`. Run account creation only from a trusted shell with database access. There is no public sign-up endpoint.

Admins can create, edit, delete, and change session status. Viewers can list and view sessions. The API returns `401` without a valid session and `403` for disallowed writes. Sessions expire after eight hours and are revoked on sign-out. Passwords and session tokens are stored as hashes. Browser cookies are HTTP-only, and the web client sends a same-origin request header on writes. Set `AUTH_SECURE_COOKIE=false` only for local HTTP. The login limiter is per process; use an edge rate limiter for deployment across multiple replicas.

## Architecture

```text
Browser -> Next.js same-origin /api routes -> Express -> Prisma -> PostgreSQL
          forwards the session cookie       checks session and role
```

- `frontend`: Next.js App Router, TypeScript, Tailwind CSS, and locally served Manrope. Route handlers in `frontend/src/app/api/` forward requests through `frontend/src/lib/proxyApi.ts` to the runtime `API_INTERNAL_URL`. The browser does not call the backend origin directly.
- `backend/src/index.ts`: Express entry point, Helmet headers, health checks, and route registration. Authentication, sessions, and trainers have separate modules in `backend/src/routes/`, `backend/src/controller/`, `backend/src/request/`, and `backend/src/model/`. Repository modules handle data access using Prisma.
- TSOA generates the session routes and OpenAPI spec as part of the backend build. `backend/src/helper/utils/openApiDocument.ts` combines that spec with the Express auth, trainer, and health routes. Regenerate after changing a TSOA controller with `pnpm --filter fitness-sessions-api tsoa:generate`; do not edit generated files by hand.
- `backend/src/prisma/migrations`: PostgreSQL stores sessions, clients, and trainers. Sessions reference client and trainer rows. The database enforces foreign keys, duration, non-empty text, and status. Prisma tracks applied migrations in `_prisma_migrations`. The separate migration job runs before the API. Do not edit an applied migration.
- The schema treats exact trimmed names as unique within each role. Clients are reused by name. Trainers are managed separately at `/trainers`, and sessions are assigned by trainer ID. Renaming a trainer updates the displayed name in all linked sessions. Trainers with future sessions cannot be removed. Removing a trainer archives the directory entry and preserves past assignments. Adding the same name restores an archived trainer.
- TanStack Query manages authentication, sessions, and trainer API data. Successful session writes update the cached list and invalidate affected queries. React Hook Form manages sign-in, session, and trainer forms. Zustand manages workspace UI state such as search, filters, sorting, pagination, and dialogs. Search, filtering, and pagination run locally; move them to the server for larger schedules.
- The API accepts timezone-qualified ISO 8601 timestamps and returns UTC. The dashboard displays time in the browser's time zone. **Upcoming** counts Scheduled sessions that start now or later. **Completed** counts every Completed session. **Total** includes all statuses.

### Database scaling and migration adoption

- Run one Prisma Client per API process. `DB_POOL_MAX` defaults to 10 per replica. Budget the sum across replicas below PostgreSQL's connection limit. Reserve connections for migrations and operations. Keep transactions short. Point the migration job at a direct database connection if the API uses an external connection pooler.
- The `(starts_at, id)` index supports stable schedule ordering. Foreign key indexes support joins and relationship checks. The existing dashboard still loads the whole schedule. Add server-side cursor pagination and indexed filtering before using it for large datasets.
- A new database needs only `pnpm migrate`. For a database already initialized with the old SQL runner, take a backup and confirm that it has exactly the tables, indexes, and constraints in `backend/src/prisma/migrations/20261216000100_initial_sessions/migration.sql`. Do not baseline an empty or partially migrated database. With `DATABASE_URL` set to that verified database, record the initial migration once, then deploy:

```sh
pnpm --filter fitness-sessions-api exec prisma migrate resolve --applied 20261216000100_initial_sessions --config src/prisma/prisma.config.ts
pnpm migrate
```

For an existing Compose volume, run the same `migrate resolve` command through the `migrate` service before the first upgrade. Do not delete the volume. The old `schema_migrations` table can remain in place.

## REST API

Swagger UI is at `/api-docs/` on the Express server. `/api-docs.json` documents sessions, trainers, authentication, and health. To try protected routes from Swagger UI, sign in with `POST /api/auth/login` first; the browser sends the session cookie on subsequent requests. Write operations require `X-Formline-Request: 1`. The default local Express address is `http://127.0.0.1:4000` when running outside Docker.

| Method | Path | Success |
| --- | --- | --- |
| GET | `/health` | `200` if the database responds, `503` otherwise |
| POST | `/api/auth/login` | `200`, returns the account and sets the session cookie |
| GET | `/api/auth/me` | `200`, returns the current account |
| POST | `/api/auth/logout` | `204`, revokes the session and clears the cookie |
| GET | `/api/sessions` | `200`, sessions ordered by start time, then ID |
| POST | `/api/sessions` | `201`, session with its UUID and a `Location` header |
| GET | `/api/sessions/:id` | `200`, one session with creation time and activity history |
| PUT | `/api/sessions/:id` | `200`, replace all editable fields |
| PATCH | `/api/sessions/:id/status` | `200`, update only `status` |
| DELETE | `/api/sessions/:id` | `204`, no response body |
| GET | `/api/trainers` | `200`, active trainers with IDs and future session counts |
| POST | `/api/trainers` | `201`, trainer created from `{ "name": "Morgan Lane" }` |
| PUT | `/api/trainers/:id` | `200`, trainer renamed |
| DELETE | `/api/trainers/:id` | `204` if archived, `409` if assigned to future sessions |

Session details show the current schedule and recorded changes to start time, status, duration, title, client, or trainer. Updates to sessions that existed before history tracking are recorded going forward; their earlier history is not backfilled.

Session creation and editing expect `trainerId` as a UUID string from the trainer directory. Session responses include both `trainerId` and `trainerName`.

```json
{
  "title": "Strength foundations",
  "clientName": "Taylor Reed",
  "trainerId": "518af31c-62e8-4982-9ae6-9222c4f742e5",
  "startsAt": "2031-03-10T09:30:00+05:30",
  "durationMinutes": 45,
  "status": "Scheduled"
}
```

The duration must be an integer from 1 to 1440 minutes. The status must be `Scheduled`, `In Progress`, `Completed`, or `Cancelled`. Data responses use `{ "data": ... }`. Errors use `{ "error": { "code": "...", "message": "..." } }`. Invalid input returns `400`, large bodies return `413`, and missing sessions return `404`.

## CI, deployment, and rollback

`.github/workflows/ci.yml` runs validation on pushes, pull requests, and manual runs. It installs locked dependencies, tests against disposable PostgreSQL, builds both workspaces and their Docker images, and smoke-tests Compose. The Render deployment job only runs after validation passes on the repository's default branch (currently `main`), outside pull requests, and when `ENABLE_RENDER_DEPLOY=true`. A push to `master` validates but does not deploy while `main` remains the default. No cloud credentials are required to run locally.

### Hosted deployment on Render

`render.yaml` provisions two Docker web services and a managed PostgreSQL 18 database. Render builds the existing frontend and backend Dockerfiles separately; it does not run Docker Compose. GitHub Actions applies the database migrations and deploys the API and web service in order. Local Compose is unchanged.

1. Push the deployment files to GitHub. In the Render Dashboard, select **New > Blueprint**, connect the repository, and use its default branch. Apply `render.yaml`. It creates `formline-api`, `formline-web`, and `formline-db` in the same default region. Both web services have auto-deploy off so GitHub Actions controls releases. The Blueprint may trigger an initial deploy; the API health check can fail until the first migration run.
2. In **formline-web > Environment**, set `API_INTERNAL_URL` to the public HTTPS URL of `formline-api`. The free web service uses the public API URL, not a private host name. On **formline-api**, the Blueprint sets `DATABASE_URL` from the managed database. Keep secure cookies enabled (the API defaults to enabled). For the first release only, add `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` to the API environment with a strong demo password. Use **Save only** on environment changes if offered; GitHub Actions will deploy both services. Remove the seed variables after you confirm sign-in.
3. In GitHub, open **Settings > Environments** and create `render`. Add the settings in the table. Copy each service ID (`srv-...`) and public URL from its Render dashboard. Create a Render API key in your account settings and enter it as a GitHub secret, never in the repository.
4. In Render Postgres, copy the **External Database URL** for GitHub Actions. Use TLS (`sslmode=require` if the URL has no SSL setting) and configure database **Access Control** so the runner can connect. Prefer a runner with known egress if you need an IP allowlist. The API continues to use Render's internal connection URL. Do not copy the database URL into the frontend or share it in logs.
5. Confirm both Render services are linked to the GitHub release branch (`main` by default). Keep Render auto-deploy off; the workflow releases the exact Git commit that passed CI.
6. For an existing environment, record the last known-good commit and take a PostgreSQL backup before deploying a schema change. Set the repository variable `ENABLE_RENDER_DEPLOY` to `true`. Run **Actions > Fitness application CI > Run workflow** on the default branch, or push to that branch. The job applies Prisma migrations, deploys and health-checks the API, then deploys and smoke-tests the web service through its API proxy. Confirm that both services show the expected commit as **Live**.

| GitHub location | Required settings |
| --- | --- |
| Repository Actions variables | `ENABLE_RENDER_DEPLOY` |
| `render` environment variables | `RENDER_API_SERVICE_ID`, `RENDER_WEB_SERVICE_ID`, `RENDER_API_URL`, `RENDER_WEB_URL` |
| `render` environment secrets | `RENDER_API_KEY`, `RENDER_DATABASE_EXTERNAL_URL` |

For a live demo, open the API `/health` and then open the web URL before trying to sign in. Free web services sleep after 15 minutes inactive and share a workspace quota. The Next.js proxy times out after eight seconds, which is shorter than a possible cold start. Free Render PostgreSQL expires after 30 days; export any data you want to keep before then. Confirm sign-in and create, update, and delete a sample session before sharing the URL.

### Rollback

1. Set `ENABLE_RENDER_DEPLOY=false` to prevent new GitHub-triggered releases. Check GitHub Actions and Render for deployments already in progress; changing the flag does not stop a release that has already started.
2. Identify the last known-good commit and check that it works with the currently applied database schema. If it does, redeploy that same commit on both Render services using their deployment history: API first, then web. Leave the database and its migration history intact.
3. Confirm the API `/health` returns `200`, the web page loads, and the web `/api/auth/me` returns `401 AUTH_REQUIRED` in a signed-out browser. Sign in and verify the affected workflow before re-enabling deployments. Fix or revert the bad change on `main` so a later deploy does not reintroduce it.

If the old code is incompatible with the current schema, prefer a forward fix. If restoring is necessary, pause writes, preserve a backup of the current database, restore a verified pre-release backup into a fresh database, and validate it with the matching application version before switching traffic. A restore can discard writes made after the backup. Do not run automated down migrations or delete the current database volume.

### Other self-hosted Docker Compose deployments

1. For a shared deployment, put the web service behind a TLS reverse proxy and set `AUTH_SECURE_COOKIE=true` in `backend/.env`. Keep the API and database ports private. Add rate limits at the proxy when you run more than one API replica.
2. Use a fresh PostgreSQL volume initialized with `POSTGRES_HOST_AUTH_METHOD=scram-sha-256` and a strong `POSTGRES_PASSWORD` injected by your deployment system. For the supplied Compose connection URL, use a URL-safe password such as one generated by `openssl rand -hex 32`. Do not reuse a volume initialized in trust mode and expect environment variables to change its authentication rules.
3. Set `API_IMAGE`, `MIGRATION_IMAGE`, and `WEB_IMAGE` to immutable release tags. Take a PostgreSQL backup before upgrading an existing stack, and retain the previous image tags. Example backup command: `docker compose exec -T db pg_dump -U tempo -Fc tempo > tempo-before.dump`. Store the dump outside the project with restricted access.
4. Build and publish the tagged images with `docker compose build` and `docker compose push api migrate web` from the release workstation. On the server, pull them and run `docker compose up -d --no-build --wait`. Verify the API health check and exercise a create, status update, and delete with test data.
5. If the schema remains compatible, set `API_IMAGE` and `WEB_IMAGE` back to the previous release and keep the migrator on the current schema release, pull, then run `docker compose up -d --no-build --wait`. Do not remove the database volume. If the migration is not backward-compatible, stop writes, restore the pre-release dump to a fresh database, validate it, and switch the previous release to that database. Restore discards writes made after the backup. Prefer a forward fix if those writes must be kept.

## Demonstration

The screenshots use fictional training data. The desktop dashboard shows session totals, the upcoming timeline, and the sortable schedule.

![Desktop dashboard with session totals, upcoming timeline, and training schedule](docs/dashboard-desktop.png)

- [Tablet dashboard](docs/dashboard-tablet.png): the same overview in a narrower layout.
- [Mobile dashboard](docs/dashboard-mobile.png): the schedule switches from a table to session cards.
- [Trainer directory](docs/trainers-desktop.png): search trainers and see their future session counts.

To try it locally, [start the Docker stack](#run-with-docker), [create an admin account](#seed-an-admin-account), and load the demo sessions:

```sh
docker compose exec -T api node backend/src/scripts/seed-demo-sessions.mjs
```

Sign in at <http://localhost:3000>, filter the schedule by date or status, open a session to view its activity, and switch to **Trainers** to see the directory.

Frontend starter: [ixartz/Next-js-Boilerplate](https://github.com/ixartz/Next-js-Boilerplate) at `67daa8bf7abe0712c246a8425d30e5edc158a066`. The project adapts its App Router structure, Next.js base config, TypeScript config, Tailwind, and Vitest setup. It omits demo pages and hosted integrations. See [the starter license](docs/IXARTZ-LICENSE). The Express HTTP/repository split uses Micro-ATS as a reference; it does not depend on MongoDB or Micro-ATS.
