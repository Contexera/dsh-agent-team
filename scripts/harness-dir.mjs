import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_HARNESS_NAME = 'deepseek-harness'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const markerPath = join(projectRoot, '.generated-harness')

// Reuse the facade's checkout after certification even when the override is unset.
const generatedName = existsSync(markerPath) ? readFileSync(markerPath, 'utf8').trim() : ''

export const harnessName = process.env.DSH_HARNESS_DIR?.trim() || generatedName || DEFAULT_HARNESS_NAME
export const harnessDir = resolve(projectRoot, '..', harnessName)

// Fail here instead of letting the wrong checkout surface as a missing build or module.
if (!existsSync(harnessDir) || !statSync(harnessDir).isDirectory()) {
  const siblings = readdirSync(join(projectRoot, '..'), { withFileTypes: true })
    .filter(entry => entry.isDirectory()
      && entry.name !== 'dsh-agent-team'
      && !entry.name.startsWith('.')
      && existsSync(join(projectRoot, '..', entry.name, 'tsconfig.base.json')))
    .map(entry => entry.name)
  const source = process.env.DSH_HARNESS_DIR !== undefined
    ? `DSH_HARNESS_DIR points the harness resolution at '${harnessName}', but ../${harnessName} does not exist.`
    : `The tsconfig facades were generated against '${harnessName}' (see .generated-harness), but ../${harnessName} no longer exists.`
  throw new Error(
    `${source}`
    + ` DSH_HARNESS_DIR is only for certification runs against an isolated tag checkout;`
    + ` the daily default is the sibling '${DEFAULT_HARNESS_NAME}' directory (checkout the latest certified release tag, then run pnpm install && pnpm build:lib inside it).`
    + ` Harness checkouts that DO exist as siblings: ${siblings.length > 0 ? siblings.join(', ') : '(none)'}.`
    + ` Fix the checkout (docs/dsh-release-compatibility.md §3.2), rerun node scripts/sync-paths.mjs against the checkout you want,`
    + ` or unset DSH_HARNESS_DIR / remove .generated-harness to fall back to the daily sibling.`,
  )
}
