FROM node:22-slim

WORKDIR /app

# Install bun for frozen-lockfile dependency installation & fast build
RUN npm install -g bun

# Install dependencies first for Docker layer caching
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# Copy application source and build frontend + server bundle
COPY . .
RUN bun run build

# Ensure persistent volume mount directory exists
RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV STBA_DATA_DIR=/app/data
ENV PORT=3000

EXPOSE 3000

CMD ["node", "--max-http-header-size=65536", "dist/server.cjs"]
