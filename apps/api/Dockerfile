# build context is the repository root: docker build -f apps/api/Dockerfile .
FROM node:22-slim AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/protocol/package.json packages/protocol/
RUN pnpm install --frozen-lockfile --filter @sniper/api...
COPY apps/api apps/api
COPY packages/protocol packages/protocol
RUN pnpm --filter @sniper/api deploy --prod /out

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out .
USER node
EXPOSE 2568
CMD ["node_modules/.bin/tsx", "src/server.ts"]
