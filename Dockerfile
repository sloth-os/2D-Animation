# syntax=docker/dockerfile:1
# The studio and its companion server. Every stage has builds for amd64 and arm64.
FROM node:24-alpine AS build
# git fetches the mm-gateway SDK, which is installed from its repository.
RUN apk add --no-cache git
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-alpine
# ffmpeg renders films without a browser, and the fonts give it letters to write with.
RUN apk add --no-cache ffmpeg font-dejavu tini && mkdir -p /films/studio && chown -R node:node /films
LABEL org.opencontainers.image.licenses="AGPL-3.0-only"
COPY --from=build /app/package.json /app/LICENSE /app/LICENSING.md /app/COMMERCIAL.md /app/
COPY --from=build /app/node_modules /app/node_modules
COPY --from=build /app/dist /app/dist
COPY --from=build /app/server /app/server
COPY --from=build /app/src /app/src
COPY --from=build /app/examples /app/examples
# Listen on the container's network. The studio still answers only to localhost and to STUDIO_ALLOWED_HOSTS.
# The asset folder opens to other programs (WebDAV) once STUDIO_DAV_PASSWORD is set.
ENV NODE_ENV=production HOST=0.0.0.0 PORT=5178 STUDIO_FILES=/films/studio
USER node
WORKDIR /films
EXPOSE 5178
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO /dev/null "http://127.0.0.1:$PORT/studio/info" || exit 1
ENTRYPOINT ["tini", "--", "node", "/app/server/main.ts"]
