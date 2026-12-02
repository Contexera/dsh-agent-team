#!/bin/sh
set -eu

# Harness Client compilation exceeds Node's default heap on small sandboxes.
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=4096}"

TEAM_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HARNESS="$TEAM_ROOT/../deepseek-harness"
cd "$TEAM_ROOT"

certified_tag() {
  # The lower bound is the one Harness version these peers certify together.
  lower_bound="$(node --input-type=module -e "
import { readFileSync } from 'node:fs'
import { dshPeerRanges } from './scripts/dsh-peers.mjs'
const ranges = [...dshPeerRanges(JSON.parse(readFileSync('package.json', 'utf8')))]
const lower = ranges.length === 1 ? /^>=(\S+)/.exec(ranges[0])?.[1] : undefined
if (lower === undefined) {
  console.error('expected exactly one DSH peer range with a >= lower bound, got: ' + ranges.join(', '))
  process.exit(1)
}
console.log(lower)
")"
  printf 'dsh-v%s\n' "$lower_bound"
}

checkout_harness() {
  HEAD_BEFORE=""
  if [ -d "$HARNESS/.git" ]; then
    HEAD_BEFORE="$(git -C "$HARNESS" rev-parse HEAD)"
    git -C "$HARNESS" fetch --depth 1 --force origin "refs/tags/$1:refs/tags/$1"
    git -C "$HARNESS" checkout -f "$1"
  else
    git clone --depth 1 --branch "$1" https://github.com/deepseek-ai/deepseek-harness.git "$HARNESS"
  fi
}

build_harness() (
  cd "$HARNESS"
  corepack pnpm install

  # tsdown treats stale directories matched by the workspace glob as members.
  for residue in "$HARNESS"/packages/*/*; do
    if [ -d "$residue" ] && [ ! -f "$residue/package.json" ]; then rm -rf "$residue"; fi
  done

  # With lib/ removed but tsbuildinfo still present, tsc -b can skip emit.
  if [ "$HEAD_BEFORE" != "$(git rev-parse HEAD)" ] || [ ! -d packages/core/agent/lib/types ]; then
    find packages apps \( -type d -name lib -o -type d -name dist \) -not -path "*/node_modules/*" -prune -exec rm -rf {} +
    find packages apps -name "*.tsbuildinfo" -not -path "*/node_modules/*" -delete
  fi

  corepack pnpm build:lib
  # Team runs Vitest directly, without Harness's native-addon test hook.
  corepack pnpm build:native-system
  corepack pnpm build:web
)

build_team() {
  corepack pnpm install
  node scripts/link-harness-packages.mjs
  npm run build
}

ensure_chrome() {
  if command -v google-chrome >/dev/null 2>&1; then return; fi
  (cd "$HARNESS/apps/web" && corepack pnpm exec playwright install chromium)
  # Give test:browser its default executable path even with Playwright Chromium.
  CHROME_BIN="$(ls "$HOME"/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | head -1)"
  if [ -n "$CHROME_BIN" ]; then ln -sf "$CHROME_BIN" /usr/bin/google-chrome; fi
}

HARNESS_TAG="$(certified_tag)"
checkout_harness "$HARNESS_TAG"
# Harness build scripts call bare pnpm.
corepack enable pnpm
build_harness
build_team
ensure_chrome
node scripts/sync-paths.mjs
