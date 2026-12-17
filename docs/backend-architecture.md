# Formline Backend Architecture

Formline is a modular monolith. One Express process serves the API. Feature modules share one PostgreSQL database and one Prisma Client per process. Keep related code together so a new feature does not require changes across unrelated folders.

## Folder Layout

| Path under `backend/src/` | Responsibility |
| --- | --- |
| `index.ts` | Start the HTTP server, create the Prisma Client, and close resources on shutdown. |
| `app.ts` | Assemble Express, register routes and middleware, and wire the feature modules. Tests can create the app without running the server entry point. |
| `modules/auth/` | Own sign-in, sign-out, session cookies, and role checks. `authRoutes.ts` handles HTTP. `authService.ts` verifies credentials and manages database-backed sessions. `password.ts` hashes and verifies passwords. |
| `modules/sessions/` | Own training-session endpoints, request schemas, model types, and Prisma queries. TSOA reads `sessionController.ts` to generate the API routes and OpenAPI spec. |
| `infrastructure/` | Configure the Prisma Client and serve Swagger. |
| `shared/http/` | Provide request validation and HTTP error handling used by multiple modules. |
| `prisma/` | Store the database schema, migration history, Prisma configuration, and admin seed. |
| `scripts/` and `test/` | Keep administrative commands and HTTP integration tests separate from request handlers. |
| `generated/` | Hold generated Prisma Client, TSOA routes, and OpenAPI output. Do not edit or commit these files. |

`tsconfig.json` and `tsoa.json` also live under `backend/src/`. The package manifest and Dockerfile stay at the backend root. The build emits runnable code to `backend/dist/`.

## Request Flow

1. The browser calls a same-origin Next.js API route. Next.js forwards the request to Express.
2. The auth module checks the session cookie for `/api/sessions`. Viewers can read sessions. Admins can modify them. Express requires the dashboard request header on writes.
3. The session controller validates input and calls the session repository. The repository uses Prisma to read PostgreSQL and run related writes in a transaction.
4. Express returns the API response. Shared error handling converts validation and unexpected errors to the standard JSON error format.

## Adding a Feature

1. Create `backend/src/modules/<feature>/`. Keep the controller, request schemas, repository, and feature types there.
2. Add a service when business rules need a separate unit. Do not add a service only to forward calls to the repository.
3. Register any required middleware in `app.ts`. Keep that file focused on wiring, not business rules.
4. Add an API integration test. If the feature changes the schema, add a Prisma migration. Do not edit an applied migration.

## Scaling Limits

- The API stores sessions in PostgreSQL, so replicas do not need sticky routing for authentication. Set `DB_POOL_MAX` per replica and reserve database connections for migrations and operations.
- Login throttling is per API process. Add a shared or edge rate limit before deploying multiple replicas.
- The dashboard still fetches the full session list. Add server-side cursor pagination and indexed filters before using it with large schedules. The current schema already indexes the stable `(starts_at, id)` sort order.

See `README.md` for local setup, migration adoption, and account creation.
