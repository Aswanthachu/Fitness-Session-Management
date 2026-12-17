# Formline | Fitness Session Management

Formline lets a training administrator create, view, edit, delete, and update the status of fitness sessions. The dashboard shows total, upcoming, and completed counts, a status breakdown, and the next five scheduled sessions. Search matches session titles, client names, and trainer names. The schedule uses a table on desktop and compact cards on mobile.

## Run with Docker

Requires Docker Engine or Docker Desktop with Compose v2. From the monorepo root:

```sh
cp -n backend/.env.example backend/.env
cp -n frontend/.env.example frontend/.env
```

Compose loads both example files as defaults. Optional `.env` files in those directories override them. Keep `API_INTERNAL_URL=http://api:4000` in the frontend container. Compose supplies `DATABASE_URL` to the API and migration job from the PostgreSQL settings. Do not put database credentials in either service env file.

Start the stack:

```sh
docker compose up --build
```

Open <http://localhost:3000>. The stack starts PostgreSQL, applies the SQL migrations, starts Express, and then starts Next.js. Only the web port is published, on `127.0.0.1`. The local database trusts connections on its isolated Compose network. Do not use that mode for a shared deployment.

```sh
docker compose exec api node -e "fetch('http://127.0.0.1:4000/health').then(async r => { console.log(await r.text()); process.exitCode = r.ok ? 0 : 1 })"
docker compose down
```

`down` keeps the named PostgreSQL volume. `down -v` deletes the database. Set `WEB_PORT` if port 3000 is in use.

## Run without Docker

Requires Node.js 24+, pnpm 11.28.1, and PostgreSQL 18. Create a PostgreSQL database and export a `DATABASE_URL` for it. Do not commit a password or a local `.env` file.

```sh
pnpm install --frozen-lockfile
pnpm migrate
pnpm --filter fitness-sessions-api build
AUTH_SECURE_COOKIE=false PORT=4000 pnpm --filter fitness-sessions-api start
```

In a second terminal, run `API_INTERNAL_URL=http://127.0.0.1:4000 pnpm --filter fitness-sessions-web dev`. This overrides the Docker service URL if `frontend/.env` exists. Use `pnpm build` for the production build. Use a separate, disposable PostgreSQL database for `TEST_DATABASE_URL`, then run `pnpm test`. The API tests create and remove a randomly named schema. Frontend tests run in jsdom and do not require PostgreSQL.

## Seed an admin account

Apply migrations and build the backend first. From the monorepo root, with `DATABASE_URL` set, run:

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

Formline has no default account. Apply migrations and build the backend, then run the following from the monorepo root with `DATABASE_URL` set. Replace the email address with your own. Use `viewer` instead of `admin` for read-only access.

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

- `frontend`: Next.js App Router, strict TypeScript, Tailwind CSS, Vitest, and locally served Manrope. The browser calls same-origin routes. Next.js forwards the requests to the internal Express URL at runtime.
- `backend/src/index.ts` starts Express and registers routes from `backend/src/generated/routes/routes.ts`. TSOA generates the routes and `backend/src/generated/swagger.json` from controllers. Request validation remains in `backend/src/request/`, and `backend/src/repo/` uses Prisma ORM with PostgreSQL. Related writes run in one transaction.
- The backend follows the Micro-ATS entry point, TSOA controllers, generated routes, and Swagger layout. It uses Prisma and PostgreSQL instead of Mongoose and MongoDB. The backend build generates Prisma Client, generates routes and the OpenAPI spec, and compiles TypeScript. Run `pnpm --filter fitness-sessions-api tsoa:generate` after changing a controller. Do not edit the generated files by hand.
- `backend/src/prisma/migrations`: PostgreSQL stores sessions, clients, and trainers. Sessions reference client and trainer rows. The database enforces foreign keys, duration, non-empty text, and status. Prisma tracks applied migrations in `_prisma_migrations`. The separate migration job runs before the API. Do not edit an applied migration.
- The schema treats exact trimmed names as unique within each role. Updating a session's names changes its references without renaming people in other sessions. Deleting a session does not delete reusable client or trainer rows.
- The initial dashboard shell is static. It makes one uncached list request. Search, status filters, and six-row pages work without network requests. Mutation responses update the local list without a refetch. This keeps the small admin workload simple. Use server-side search, pagination, and aggregate queries before growing to large schedules.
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

Swagger UI is at `/api-docs/` on the Express server. The generated OpenAPI document is at `/api-docs.json`. The default local Express address is `http://127.0.0.1:4000` when running outside Docker.

| Method | Path | Success |
| --- | --- | --- |
| GET | `/health` | `200` if the database responds, `503` otherwise |
| GET | `/api/sessions` | `200`, sessions ordered by start time, then ID |
| POST | `/api/sessions` | `201`, session with its UUID and a `Location` header |
| GET | `/api/sessions/:id` | `200`, one session |
| PUT | `/api/sessions/:id` | `200`, replace all editable fields |
| PATCH | `/api/sessions/:id/status` | `200`, update only `status` |
| DELETE | `/api/sessions/:id` | `204`, no response body |

```json
{
  "title": "Strength foundations",
  "clientName": "Taylor Reed",
  "trainerName": "Morgan Lane",
  "startsAt": "2031-03-10T09:30:00+05:30",
  "durationMinutes": 45,
  "status": "Scheduled"
}
```

The duration must be an integer from 1 to 1440 minutes. The status must be `Scheduled`, `In Progress`, `Completed`, or `Cancelled`. Data responses use `{ "data": ... }`. Errors use `{ "error": { "code": "...", "message": "..." } }`. Invalid input returns `400`, large bodies return `413`, and missing sessions return `404`.

## CI, deployment, and rollback

The GitHub Actions workflow installs locked dependencies, tests against real PostgreSQL, builds both workspaces, builds the Docker images, and smoke-tests the Compose stack. It does not deploy automatically. No cloud credentials or public repository are required to run locally.

1. For a shared deployment, put the web service behind a TLS reverse proxy and set `AUTH_SECURE_COOKIE=true` in `backend/.env`. Keep the API and database ports private. Add rate limits at the proxy when you run more than one API replica.
2. Use a fresh PostgreSQL volume initialized with `POSTGRES_HOST_AUTH_METHOD=scram-sha-256` and a strong `POSTGRES_PASSWORD` injected by your deployment system. For the supplied Compose connection URL, use a URL-safe password such as one generated by `openssl rand -hex 32`. Do not reuse a volume initialized in trust mode and expect environment variables to change its authentication rules.
3. Set `API_IMAGE`, `MIGRATION_IMAGE`, and `WEB_IMAGE` to immutable release tags. Take a PostgreSQL backup before upgrading an existing stack, and retain the previous image tags. Example backup command: `docker compose exec -T db pg_dump -U tempo -Fc tempo > tempo-before.dump`. Store the dump outside the project with restricted access.
4. Build and publish the tagged images with `docker compose build` and `docker compose push api migrate web` from the release workstation. On the server, pull them and run `docker compose up -d --no-build --wait`. Verify the API health check and exercise a create, status update, and delete with test data.
5. If the schema remains compatible, set `API_IMAGE` and `WEB_IMAGE` back to the previous release and keep the migrator on the current schema release, pull, then run `docker compose up -d --no-build --wait`. Do not remove the database volume. If the migration is not backward-compatible, stop writes, restore the pre-release dump to a fresh database, validate it, and switch the previous release to that database. Restore discards writes made after the backup. Prefer a forward fix if those writes must be kept.

## Demonstration

- [Desktop dashboard](docs/dashboard-desktop.png)
- [Tablet dashboard](docs/dashboard-tablet.png)
- [Mobile dashboard](docs/dashboard-mobile.png)

Frontend starter: [ixartz/Next-js-Boilerplate](https://github.com/ixartz/Next-js-Boilerplate) at `67daa8bf7abe0712c246a8425d30e5edc158a066`. The project adapts its App Router structure, Next.js base config, TypeScript config, Tailwind, and Vitest setup. It omits demo pages and hosted integrations. See [the starter license](docs/IXARTZ-LICENSE). The Express HTTP/repository split uses Micro-ATS as a reference; it does not depend on MongoDB or Micro-ATS.
