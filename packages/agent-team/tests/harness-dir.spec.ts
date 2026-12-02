import { spawnSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, it } from 'vitest'

const scripts = fileURLToPath(new URL('../../../scripts/', import.meta.url))
let root: string
let project: string

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'harness-dir-')))
  project = join(root, 'repo')
  const target = join(project, 'scripts')
  await mkdir(target, { recursive: true })
  for (const script of ['harness-dir.mjs', 'link-harness-packages.mjs']) {
    await copyFile(join(scripts, script), join(target, script))
  }
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const run = (args: string[], override?: string) => {
  const env = { ...process.env }
  delete env.DSH_HARNESS_DIR
  if (override !== undefined) env.DSH_HARNESS_DIR = override
  return spawnSync(process.execPath, args, { cwd: project, env, encoding: 'utf8' })
}

const resolveHarness = (override?: string) => run([
  '--input-type=module',
  '-e',
  "import { harnessName, harnessDir } from './scripts/harness-dir.mjs'; console.log(JSON.stringify([harnessName, harnessDir]))",
], override)

it('resolves the daily sibling with no marker or override', async () => {
  const path = join(root, 'deepseek-harness')
  await mkdir(path)
  const result = resolveHarness()
  expect(result.status, result.stderr).toBe(0)
  expect(JSON.parse(result.stdout)).toEqual(['deepseek-harness', path])
})

it('trims the generated marker, uses it for a blank override, and prefers a nonblank override', async () => {
  const marked = join(root, 'marked-harness')
  const explicit = join(root, 'explicit-harness')
  await Promise.all([
    mkdir(marked),
    mkdir(explicit),
    writeFile(join(project, '.generated-harness'), ' marked-harness\r\n'),
  ])

  for (const [override, expected] of [['   ', ['marked-harness', marked]], [' explicit-harness ', ['explicit-harness', explicit]]] as const) {
    const result = resolveHarness(override)
    expect(result.status, result.stderr).toBe(0)
    expect(JSON.parse(result.stdout)).toEqual(expected)
  }
})

it('does not fall back when the selected checkout does not exist', async () => {
  const daily = join(root, 'deepseek-harness')
  await mkdir(daily)
  await writeFile(join(daily, 'tsconfig.base.json'), '{}')
  await writeFile(join(project, '.generated-harness'), 'missing-marker-checkout')

  const fromMarker = resolveHarness()
  expect(fromMarker.status).toBe(1)
  expect(fromMarker.stderr).toContain("The tsconfig facades were generated against 'missing-marker-checkout'")
  expect(fromMarker.stderr).toContain('Harness checkouts that DO exist as siblings: deepseek-harness.')
  expect(fromMarker.stderr).toContain('docs/dsh-release-compatibility.md')

  const fromEnv = resolveHarness('missing-env-checkout')
  expect(fromEnv.status).toBe(1)
  expect(fromEnv.stderr).toContain("DSH_HARNESS_DIR points the harness resolution at 'missing-env-checkout'")
})

it('links workspace and vendor packages, repairs a moved package, and preserves healthy links', async () => {
  const harness = join(root, 'deepseek-harness')
  const workspace = join(harness, 'packages', 'core', 'agent-before')
  const moved = join(harness, 'packages', 'core', 'agent-after')
  const vendor = join(harness, 'vendor', 'cordis')
  const install = async (path: string, name: string) => {
    await mkdir(path, { recursive: true })
    await writeFile(join(path, 'package.json'), JSON.stringify({ name }))
  }
  await install(workspace, '@deepseek-ai/dsh-agent')
  await install(vendor, '@deepseek-ai/cordis')
  const runLinker = () => run(['scripts/link-harness-packages.mjs'])
  const agentLink = join(project, 'node_modules', '@deepseek-ai', 'dsh-agent')
  const first = runLinker()
  expect(first.status, first.stderr).toBe(0)
  expect(await realpath(agentLink)).toBe(await realpath(workspace))

  await rm(workspace, { recursive: true })
  await install(moved, '@deepseek-ai/dsh-agent')
  const second = runLinker()
  expect(second.status, second.stderr).toBe(0)
  expect(second.stdout).toContain('linked 1 sibling packages')
  expect(await realpath(agentLink)).toBe(await realpath(moved))
  expect(await realpath(join(dirname(agentLink), 'cordis'))).toBe(await realpath(vendor))
  expect(await realpath(join(project, 'node_modules', '@contexera', 'dsh-agent-team'))).toBe(await realpath(project))
})
