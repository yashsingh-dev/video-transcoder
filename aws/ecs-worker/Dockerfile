FROM node:22-slim

ARG SHAKA_PACKAGER_VERSION=v3.9.3

# Install ffmpeg (includes ffprobe), curl, ca-certificates, and Shaka Packager
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg curl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && ARCH="$(dpkg --print-architecture)" \
  && if [ "$ARCH" = "amd64" ]; then PACKAGER_ARCH="x64"; \
     elif [ "$ARCH" = "arm64" ]; then PACKAGER_ARCH="arm64"; \
     else echo "Unsupported architecture: $ARCH" && exit 1; fi \
  && curl -fsSL "https://github.com/shaka-project/shaka-packager/releases/download/${SHAKA_PACKAGER_VERSION}/packager-linux-${PACKAGER_ARCH}" \
     -o /usr/local/bin/packager \
  && chmod +x /usr/local/bin/packager

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

# Ensure /tmp/transcode exists and is writable
RUN mkdir -p /tmp/transcode

CMD ["node", "src/index.js"]
