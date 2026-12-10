#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/backups"
mkdir -p "$DIST_DIR"
OUT_ZIP="$DIST_DIR/大数据2班+樊军政-赖志鹏-江南-张林杰+面向校园社团的活动场地预约与冲突管理系统.zip"

rm -f "$DIST_DIR"/*.zip
cd "$ROOT_DIR"
zip -r "$OUT_ZIP" \
  package.json \
  .env.example \
  .nvmrc \
  .dockerignore \
  Dockerfile \
  render.yaml \
  README.md \
  server \
  client/package.json \
  client/index.html \
  client/vite.config.js \
  client/public \
  client/src \
  scripts \
  docs \
  -x "*/node_modules/*" "*/.DS_Store" >/dev/null

echo "Created submission package: $OUT_ZIP"
