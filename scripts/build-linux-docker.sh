#!/usr/bin/env bash
set -euo pipefail

echo "==> Building Linux packages via Docker (electronuserland/builder:wine)..."
docker run --rm \
  --volume "${PWD}:/project" \
  --volume "${HOME}/.cache/electron-builder:/root/.cache/electron-builder" \
  --workdir /project \
  electronuserland/builder:wine \
  /bin/bash -c "npm ci && npm run build:linux"

echo "==> Linux packages successfully created in dist/"
ls -la dist/*.deb dist/*.AppImage 2>/dev/null || true
