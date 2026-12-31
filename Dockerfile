FROM node:22-bookworm-slim

WORKDIR /app

# Copy package manifests and .npmrc (legacy-peer-deps=true) first for fast cached builds
COPY package.json package-lock.json* .npmrc ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund

# Copy source code and build production frontend
COPY . .
RUN npm run build

# Hugging Face Spaces runs containers as non-root UID 1000 and routes traffic to port 7860
RUN chown -R node:node /app
USER node

ENV NODE_ENV=production
ENV PORT=7860

EXPOSE 7860

CMD ["npx", "tsx", "server.ts"]
