FROM node:24.22.1-bookworm-slim AS frontend
WORKDIR /build/app/frontend
COPY app/frontend/package*.json ./
RUN npm ci
COPY app/frontend/ ./
RUN npm run build

FROM node:24.22.1-bookworm-slim AS backend
WORKDIR /build/app/backend
COPY app/backend/package*.json ./
RUN npm ci --omit=dev

FROM node:24.22.1-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 DATA_DIR=/srv/data
WORKDIR /srv/app/backend
COPY --from=backend /build/app/backend/node_modules ./node_modules
COPY app/backend/ ./
COPY --from=frontend /build/app/frontend/dist ./public
COPY docs/database /srv/docs/database
RUN mkdir -p /srv/data && chown -R node:node /srv
USER node
EXPOSE 3000
CMD ["node", "server.js"]
