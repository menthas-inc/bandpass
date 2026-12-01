# The Bandpass server (spec 006). Built from the repo root: docker build -f server/Dockerfile .
# Node alone (node:sqlite needs 22.13 or later): since spec 022 slice D the night runs on the jobs' side (ml/jobs/Dockerfile).
# Runs as root because a Railway volume is mounted root-owned (accepted 2026-11-18: the image holds the server's own files, nothing else).
FROM node:22-slim
WORKDIR /app
COPY server/ server/
ENV DATA_DIR=/data
CMD ["node", "server/main.mjs"]
