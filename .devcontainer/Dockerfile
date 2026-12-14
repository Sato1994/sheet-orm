FROM node:22-slim

# Enable corepack (pnpm version is managed by package.json's packageManager field)
RUN corepack enable

# Install minimal tools
RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Create pnpm store directory with correct ownership for volume mount
RUN mkdir -p /home/node/.local/share/pnpm && \
    chown -R node:node /home/node/.local

# Set working directory with correct ownership
WORKDIR /workspace
RUN chown node:node /workspace

# Switch to non-root user
USER node

# Keep container running (for dev container)
CMD ["sleep", "infinity"]
