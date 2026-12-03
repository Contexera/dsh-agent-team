import { spawnSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, it } from 'vitest'

const gate = fileURLToPath(new URL('../../../scripts/check-e2e-docs.mjs', import.meta.url))
const catalogEntry = '`scripts/e2e/team-example.e2e.ts`'
const catalogWithAlias = catalogEntry + ' `example-alias`'
let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'e2e-docs-'))
  await mkdir(join(root, 'scripts', 'e2e'), { recursive: true })
  await mkdir(join(root, 'docs', 'development'), { recursive: true })
  await copyFile(gate, join(root, 'scripts', 'check-e2e-docs.mjs'))
  await writeFile(join(root, 'scripts', 'e2e', 'team-example.e2e.ts'), '')
  await writeFile(join(root, 'scripts', 'README.md'), '[Catalog](../docs/development/e2e-lanes.md)')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

async function check(target: string, zh: string) {
  await writeFile(join(root, 'docs', 'development', 'e2e-lanes.md'), catalogWithAlias)
  await writeFile(join(root, 'docs', 'development', 'e2e-lanes.zh.md'), zh)
  // The live map is the contract, not how its declaration is formatted.
  await writeFile(join(root, 'scripts', 'browser-runner.mjs'),
    `export const LANE_ALIASES = new Map()\nLANE_ALIASES.set("example-alias", "${target}")\n`
    + "export const laneNameFromFile = name => name.slice(0, -'.e2e.ts'.length)\n")
  return spawnSync(process.execPath, [join(root, 'scripts', 'check-e2e-docs.mjs')], { encoding: 'utf8' })
}

it('accepts a real alias documented in both catalogs', async () => {
  const result = await check('team-example', catalogWithAlias)
  expect(result.status, result.stderr).toBe(0)
})

it('reports a nonexistent alias target and a missing alias translation', async () => {
  const result = await check('retired-lane', catalogEntry)
  expect(result.status).toBe(1)
  expect(result.stderr).toContain("target 'retired-lane' (from 'example-alias') does not exist")
  expect(result.stderr).toContain("e2e-lanes.zh.md: missing documented alias 'example-alias'")
})

it('reports missing and retired lanes in the translated catalog even when the alias is valid', async () => {
  const result = await check('team-example', '`team-retired.e2e.ts` `example-alias`')
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('e2e-lanes.zh.md: missing entry for scripts/e2e/team-example.e2e.ts')
  expect(result.stderr).toContain('e2e-lanes.zh.md: references nonexistent scripts/e2e/team-retired.e2e.ts')
  expect(result.stderr).toContain('e2e-lanes.md and e2e-lanes.zh.md do not cover the exact same set of lanes')
})
