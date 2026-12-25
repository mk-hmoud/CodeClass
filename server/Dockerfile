FROM node:26-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig*.json ./
COPY src ./src

RUN npm run build

# ---- runtime ----
FROM node:26-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
# schema.sql and migrations/ are applied by the server at startup (config/migrate.ts).
COPY db/schema.sql ./db/schema.sql
COPY db/migrations ./db/migrations

ENV NODE_ENV=production

EXPOSE 5000

USER node

CMD ["node", "-r", "dotenv/config", "dist/server.js"]
