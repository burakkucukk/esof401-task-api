# ESOF401 Task API - production image
FROM node:24-alpine

ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app

# Install production dependencies first so this layer is cached between code changes.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY src ./src

# Run as the unprivileged "node" user that ships with the official image.
USER node
EXPOSE 3000

# Docker marks the container unhealthy if /health stops answering.
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health > /dev/null || exit 1

CMD ["node", "src/server.js"]
