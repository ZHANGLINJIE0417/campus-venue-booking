FROM node:22-slim

WORKDIR /app

COPY client/package*.json ./client/
RUN npm --prefix client install --no-audit --no-fund

COPY client/ ./client/
RUN npm --prefix client run build

COPY package.json ./
COPY server/ ./server/
COPY scripts/ ./scripts/

RUN mkdir -p /app/data /app/backups

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001 \
    DISABLE_HTTPS=1 \
    AUTO_SEED=1 \
    DB_PATH=/app/data/campus_booking.db

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/src/index.js"]
