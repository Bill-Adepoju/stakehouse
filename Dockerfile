# One Dockerfile, three images (targets): api, payments, web.
# The API and the payment mock run their TypeScript directly on Node 24 (type stripping),
# so they need no build step. The web app is built once and served by Next's standalone server.

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/payments-mock/package.json apps/payments-mock/
COPY apps/web/package.json apps/web/
# No install scripts are needed at runtime (husky, Cypress binary, etc. are dev-only).
RUN npm ci --ignore-scripts --no-audit --no-fund

FROM deps AS source
COPY packages ./packages
COPY apps ./apps

FROM source AS api
ENV NODE_ENV=production
EXPOSE 4000
USER node
CMD ["node", "apps/api/src/main.ts"]

FROM source AS payments
ENV NODE_ENV=production
EXPOSE 4100
USER node
CMD ["node", "apps/payments-mock/src/main.ts"]

FROM source AS web-build
# Baked into the browser bundle: where the browser reaches the API.
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w @stakehouse/web

FROM node:24-alpine AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=web-build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
EXPOSE 3000
USER node
CMD ["node", "apps/web/server.js"]
