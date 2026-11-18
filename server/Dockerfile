# The Bandpass server (spec 006). Built from the repo root: docker build -f server/Dockerfile .
# Slices A and B need Node alone; slice C adds the nightly's Python (ml/docker/Dockerfile) to this image.
# node:sqlite needs Node 22.13 or later. Runs as root because a Railway volume is mounted root-owned (accepted 2026-11-18:
# the image holds the server's own files and nothing else, and has no dependency to run an install script).
FROM node:22-slim
WORKDIR /app
COPY server/ server/
ENV DATA_DIR=/data
CMD ["node", "server/main.mjs"]
