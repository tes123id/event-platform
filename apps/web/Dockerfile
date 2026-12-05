FROM node:22-alpine AS build

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/web/package.json apps/web/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/api/vendor apps/api/vendor
COPY packages/shared/package.json packages/shared/package.json
RUN pnpm install --frozen-lockfile

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @event-platform/shared build \
  && pnpm --filter @event-platform/web build

FROM node:22-alpine AS runner

ENV NODE_ENV=production
ENV PORT=3001
WORKDIR /app

COPY --from=build /app/apps/web/dist ./dist
COPY apps/web/server.mjs ./server.mjs

USER node
EXPOSE 3001

CMD ["node", "server.mjs"]
