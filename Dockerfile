# pg_dump must match the PostgreSQL major version of the stack (postgres:16-alpine).
# Alpine 3.23 no longer ships postgresql16-client; keep 3.22 until the stack moves to a newer PostgreSQL.
FROM node:24-alpine3.22 AS base
RUN apk add --no-cache postgresql16-client

FROM base AS verify
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm test && npm run build

FROM verify AS build
# Keep browser packages in dist only. Alpine loads the musl builds of sharp.
RUN npm prune --omit=dev --ignore-scripts --no-audit --no-fund \
 && rm -rf node_modules/@img/sharp-linux-* node_modules/@img/sharp-libvips-linux-* \
 && node -e "require('sharp'); require('pg'); require('express')"

FROM base
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node server ./server
COPY --chown=node:node shared ./shared
COPY --chown=node:node package.json ./
ENV WIBO_FILES_DIR=/data/wibo
# Fresh named volumes inherit this ownership on first mount.
RUN mkdir -p /data/wibo /backups && chown node:node /data/wibo /backups
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server/index.mjs"]
