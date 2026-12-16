FROM node:24-bookworm-slim AS base
WORKDIR /app

FROM base AS package-manager
RUN npm install --global pnpm@11.28.1
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

FROM package-manager AS prod-deps
RUN pnpm install --filter fitness-sessions-api --prod --frozen-lockfile

FROM package-manager AS tooling
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN pnpm install --filter fitness-sessions-api --frozen-lockfile
COPY backend/prisma.config.ts ./backend/
COPY backend/prisma ./backend/prisma

FROM tooling AS client
RUN pnpm --filter fitness-sessions-api generate

FROM tooling AS migrator
WORKDIR /app/backend
USER node
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

FROM base AS runtime
ENV NODE_ENV=production HOST=0.0.0.0
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/backend/node_modules ./backend/node_modules
COPY --chown=node:node backend/package.json backend/index.ts ./backend/
COPY --chown=node:node backend/routes ./backend/routes
COPY --chown=node:node backend/src ./backend/src
COPY --from=client --chown=node:node /app/backend/src/generated/prisma ./backend/src/generated/prisma
USER node
EXPOSE 4000
CMD ["node", "backend/index.ts"]
