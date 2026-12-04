# One container = the whole online game: web client + accounts/ranked/match server.
#   docker build -t legends-of-eternity .
#   docker run -p 8080:8080 -v loe-data:/data legends-of-eternity
FROM node:22-slim AS web
WORKDIR /app
COPY data ./data
COPY assets ./assets
COPY web/package*.json ./web/
RUN cd web && npm ci --no-audit --no-fund
COPY web ./web
RUN rm -f web/public/assets && cp -r assets web/public/assets && cd web && npx vite build && find dist -name '*.ogg' -delete

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 LOE_DB=/data/db.json LOE_STATIC=/app/web/dist
COPY server/package*.json ./server/
RUN cd server && npm install --omit=dev --no-audit --no-fund
COPY data ./data
COPY web/src/core ./web/src/core
COPY web/src/net ./web/src/net
COPY server ./server
COPY --from=web /app/web/dist ./web/dist
VOLUME /data
EXPOSE 8080
USER node
CMD ["node", "server/index.js"]
