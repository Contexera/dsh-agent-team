#!/usr/bin/env bash
# Make one disposable Team copy beside an already built, isolated Harness.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd -P)
repo=$(git -C "$here" rev-parse --show-toplevel)
if [[ $# -lt 1 ]]; then
  echo "Usage: bash rehearse.sh ISOLATED_HARNESS [patch-name ...]" >&2
  exit 2
fi
harness=$(cd "$1" && pwd -P)
shift
if [[ "$harness" -ef "$repo/../deepseek-harness" || "$harness" == "$repo"/* ]]; then
  echo "Choose a separate Harness outside the daily checkout." >&2
  exit 2
fi
for file in packages/core/session/lib/types/index.d.ts packages/client/ui-sidebar/lib/types/client/index.d.ts; do
  [[ -f "$harness/$file" ]] || { echo "Build the selected Harness first. Missing $file" >&2; exit 2; }
done
export DSH_HARNESS_DIR="${harness##*/}"
revision=$(git -C "$repo" rev-parse --verify --end-of-options "${TEAM_REF:-HEAD}^{commit}")
copy=$(mktemp -d "$(dirname "$harness")/team-trial.XXXXXXXX")
echo "Team $revision in $copy"
echo "Harness $harness"
cd "$copy"
git -C "$repo" archive "$revision" | tar -xf -
install=--frozen-lockfile
for name in "$@"; do
  [[ "$name" =~ ^[a-z-]+$ ]] || { echo "Expected a patch name" >&2; exit 2; }
  echo "Applying $name"
  git apply --check "$here/prototypes/$name.patch"
  git apply "$here/prototypes/$name.patch"
  if [[ "$name" == react-deps ]]; then install=--no-frozen-lockfile; fi
done
pnpm install --prefer-offline "$install" > install.log 2>&1 || { tail -30 install.log; exit 2; }
node scripts/link-harness-packages.mjs
node scripts/sync-paths.mjs
node --input-type=module <<'JS'
import { realpathSync, readFileSync } from 'node:fs'
import { harnessDir } from './scripts/harness-dir.mjs'
for (const name of ['cordis', 'dsh-session', 'dsh-tools', 'dsh-system-prompt', 'dsh-storage-sqlite']) {
  const dir = realpathSync('node_modules/@deepseek-ai/' + name)
  console.log(name, JSON.parse(readFileSync(dir + '/package.json')).version, dir)
  if (name !== 'dsh-storage-sqlite' && !dir.startsWith(harnessDir + '/')) throw Error('Unexpected source for ' + name)
}
JS
failed=0
check() {
  local label=$1 status=0
  shift
  "$@" > "$label.log" 2>&1 || status=$?
  printf '%s exit %s\n' "$label" "$status"
  if [[ "$status" != 0 ]]; then failed=1; fi
}
check typert npm run generate:typert
printf 'Typert Host diagnostics: '
grep -c 'typert(host)' typert.log || true
check ui node scripts/audit-ui-parity.mjs
grep -E '^(errors|warnings) ' ui.log || true
# Keep prototype tests out of baseline TypeScript diagnostics.
check types bash -c 'node "$1" > types.tsv' _ "$here/check-types.mjs"
cat types.log
for name in registry cold-session prompt; do
  cp "$here/prototypes/$name.spec.ts" "packages/agent-team/tests/alpha-$name.spec.ts"
done
check probes node_modules/.bin/vitest run alpha-cold-session.spec.ts alpha-registry.spec.ts alpha-prompt.spec.ts --retry=0
check components node_modules/.bin/vitest run timeline-scroll.client.spec.tsx team-member-editor.client.spec.tsx thread-actions.client.spec.tsx --retry=0
tail -6 probes.log
tail -6 components.log
echo "Logs and types.tsv in $copy"
exit "$failed"
