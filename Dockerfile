FROM node:24.18.0-bookworm-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN corepack enable && pnpm install --frozen-lockfile

RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

COPY apps/api apps/api
COPY apps/web apps/web
ARG FLOWPAY_API_ORIGIN=http://api:3001
ENV FLOWPAY_API_ORIGIN=${FLOWPAY_API_ORIGIN}
RUN pnpm build && chown -R node:node /app/apps/web/.next

ENV NODE_ENV=production
USER node
