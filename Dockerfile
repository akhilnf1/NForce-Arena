# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# NForce Arena — single-deployable image.
# The Fastify API (apps/api) serves the built React app (apps/web) as static
# files, so one container serves both API (/api/*) and the SPA.
# ---------------------------------------------------------------------------

# ---- build stage ----
FROM node:20-bookworm AS build
WORKDIR /app

# Manifests first for a cacheable dependency layer.
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/shared/package.json ./packages/shared/package.json
RUN npm ci

# Source, then generate the Prisma client and build shared -> api -> web.
COPY . .
RUN npm run prisma:generate --workspace @nforce/api
RUN npm run build

# ---- runtime stage ----
FROM node:20-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

# Prisma needs openssl at runtime.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Full node_modules (keeps the Prisma CLI + tsx available for the release-phase
# `prisma migrate deploy` and idempotent seed) plus built output and the Prisma
# schema/migrations. Workspace symlinks in node_modules resolve to the copied
# apps/* and packages/* directories.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=build /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /app/packages/shared/dist ./packages/shared/dist

# Serve the built SPA from the API (single-deployable mode).
ENV WEB_DIST_DIR=/app/apps/web/dist
ENV API_HOST=0.0.0.0
ENV API_PORT=4000
EXPOSE 4000

CMD ["node", "apps/api/dist/server.js"]
