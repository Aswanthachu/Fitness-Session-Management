FROM node:24-bookworm-slim AS deps
WORKDIR /app
RUN npm install --global pnpm@11.28.1
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN pnpm install --filter fitness-sessions-api --prod --frozen-lockfile

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/backend/node_modules ./backend/node_modules
COPY --chown=node:node backend/package.json ./backend/
COPY --chown=node:node backend/index.ts ./backend/
COPY --chown=node:node backend/routes ./backend/routes
COPY --chown=node:node backend/src ./backend/src
COPY --chown=node:node backend/migrations ./backend/migrations
USER node
EXPOSE 4000
CMD ["node", "backend/index.ts"]
