# ==============================================================================
# server/Dockerfile — Multi-stage Build for ShopFlow Backend API
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Build & Dependencies
# ------------------------------------------------------------------------------
FROM node:20-alpine AS builder

WORKDIR /app

# Install build dependencies if native addons require them
RUN apk add --no-cache python3 make g++

# Copy dependency manifests first for optimal Docker layer caching
COPY package*.json ./

# Install production dependencies only
RUN npm ci --only=production

# ------------------------------------------------------------------------------
# Stage 2: Production Runner Image
# ------------------------------------------------------------------------------
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000

# Create non-root node user and group
RUN addgroup -S shopflow && adduser -S shopflow -G shopflow

# Copy production node_modules from builder stage
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package*.json ./

# Copy application source code
COPY ./src ./src

# Set permission for non-root shopflow user
RUN chown -R shopflow:shopflow /app

USER shopflow

EXPOSE 5000

# Healthcheck command for container orchestrators
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:5000/api/health || exit 1

CMD ["npm", "start"]
