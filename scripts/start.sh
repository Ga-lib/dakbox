#!/usr/bin/env bash
# Starts the production build. Next leaves the static files out of the standalone folder, so they are copied in.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .next/standalone/.next
cp -r .next/static .next/standalone/.next/
[ -d public ] && cp -r public .next/standalone/
cd .next/standalone
exec env HOSTNAME=0.0.0.0 node server.js
