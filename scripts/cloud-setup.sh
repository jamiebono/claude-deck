#!/usr/bin/env bash
# Cloud environment setup for claude-deck (Linux).
# Mirrors .github/workflows/check.yml: Node 24 + `npm ci`.
set -euo pipefail

REQUIRED_NODE_MAJOR=24

node_major() { node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }

# 1. Node 24+ (esbuild targets node24; CI pins 24).
if [ "$(node_major)" -lt "$REQUIRED_NODE_MAJOR" ]; then
  echo "Installing Node ${REQUIRED_NODE_MAJOR}.x (found: $(node -v 2>/dev/null || echo none))"
  SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo"
  curl -fsSL "https://deb.nodesource.com/setup_${REQUIRED_NODE_MAJOR}.x" | $SUDO -E bash -
  $SUDO apt-get install -y nodejs
fi
echo "node $(node -v), npm $(npm -v)"

# 2. Dependencies from the lockfile. The lock already carries the linux-x64
#    builds of esbuild and @resvg/resvg-js, so no native compile is needed.
cd "${CLAUDE_PROJECT_DIR:-$(pwd)}"
npm ci --no-audit --no-fund

# 3. Smoke check: bundle the plugin so a broken install fails setup, not the session.
npm run build
