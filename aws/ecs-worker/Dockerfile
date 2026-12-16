FROM node:22-alpine

# Install ffmpeg (includes ffprobe)
RUN apk add --no-cache ffmpeg

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

# Ensure /tmp/transcode exists and is writable
RUN mkdir -p /tmp/transcode

CMD ["node", "src/index.js"]
