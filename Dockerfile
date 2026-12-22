# syntax=docker/dockerfile:1
FROM node:24.24.0-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1 CLERK_TELEMETRY_DISABLED=true
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates poppler-utils libgomp1 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS model
COPY scripts/setup-model.mjs ./scripts/
RUN node scripts/setup-model.mjs

FROM base AS dependencies
RUN npm install --global pnpm@12.30.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,target=/pnpm/store pnpm install --frozen-lockfile --ignore-scripts --store-dir=/pnpm/store

FROM dependencies AS build
COPY . .
ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/ NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/
# No production database or server credentials at build time.
RUN test -n "$NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY" && \
    DB_HOST=localhost DB_PORT=5432 DB_NAME=build DB_USER=build DB_PASSWORD=build \
    CLERK_SECRET_KEY=build-only CLERK_WEBHOOK_SECRET=build-only pnpm build && rm -rf .next/cache

FROM dependencies AS runtime
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=model /app/.models ./.models
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/src ./src
COPY --from=build /app/tsconfig.json /app/drizzle.config.ts /app/next.config.ts ./
USER node
EXPOSE 3000
CMD ["node","node_modules/next/dist/bin/next","start","-H","0.0.0.0","-p","3000"]
