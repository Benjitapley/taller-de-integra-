FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS base
WORKDIR /web
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY next.config.ts tsconfig.json ./
COPY public/ ./public/
COPY src/ ./src/
ARG FASTAPI_ORIGIN
ENV NEXT_PUBLIC_ROOMIES_VISUAL_REVIEW=false
RUN test -n "$FASTAPI_ORIGIN" && npm run build

FROM base AS production-dependencies
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM base AS runtime
ARG FASTAPI_ORIGIN
ENV NODE_ENV=production PORT=3000 FASTAPI_ORIGIN=$FASTAPI_ORIGIN
COPY package.json ./
COPY --from=production-dependencies /web/node_modules ./node_modules
COPY --from=build /web/next.config.ts /web/tsconfig.json ./
COPY --from=build /web/public ./public
COPY --from=build --chown=node:node /web/.next ./.next
USER node
EXPOSE 3000
CMD ["npm", "run", "start", "--", "--hostname", "0.0.0.0", "--port", "3000"]
