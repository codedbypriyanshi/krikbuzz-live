# Stage 1: Build React (Vite) frontend
FROM node:20-bookworm-slim AS client-builder
WORKDIR /app/client
COPY client/package.json ./
RUN npm install
COPY client/ ./
RUN npm run build

# Stage 2: Build TypeScript backend (includes native better-sqlite3 build tools)
FROM node:20-bookworm-slim AS server-builder
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
COPY server/package.json ./
RUN npm install
COPY server/ ./
RUN npm run build

# Stage 3: Minimal production runtime
FROM node:20-bookworm-slim AS runner
WORKDIR /app/server
ENV NODE_ENV=production
ENV PORT=4000
ENV DB_PATH=/app/data/krikbuzz.db
ENV STATIC_DIR=/app/client/dist

# Copy compiled server + production node_modules (already compiled for linux/bookworm)
COPY --from=server-builder /app/server/package.json ./
COPY --from=server-builder /app/server/node_modules ./node_modules
COPY --from=server-builder /app/server/dist ./dist

# Copy built frontend
COPY --from=client-builder /app/client/dist /app/client/dist

# Create persistent SQLite directory
RUN mkdir -p /app/data

EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/index.js"]
