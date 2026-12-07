import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFile as execFileCallback } from 'node:child_process'
import { promisify } from 'node:util'
import { harnessDir } from '../harness-dir.mjs'
import { renderTemplate, spawnInherited, waitForExit } from '../harness-staging.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const harness = harnessDir
const chrome = process.env.CHROME_PATH ?? '/usr/bin/google-chrome'
const temporary = await mkdtemp(join(tmpdir(), 'dsh-agent-team-browser-perf-'))
const home = join(temporary, 'home')
const source = join(root, 'scripts/team-performance/team-performance.e2e.ts')
const support = join(root, 'scripts/e2e/support.ts')
const renderedScenario = join(harness, 'apps/web/stress-tests/__external-agent-team-performance.stress.ts')
const renderedSupport = join(harness, 'apps/web/tests/__external-agent-team-support.ts')
const execFile = promisify(execFileCallback)

try {
  await access(join(harness, 'apps/web/dist/index.html'), constants.R_OK)
  await access(chrome, constants.X_OK)
  const [teamCommit, harnessCommit] = await Promise.all([
    execFile('git', ['-C', root, 'rev-parse', 'HEAD']).then(result => result.stdout.trim()).catch(() => 'unknown'),
    execFile('git', ['-C', harness, 'rev-parse', 'HEAD']).then(result => result.stdout.trim()).catch(() => 'unknown'),
  ])
  const [scenarioSource, supportSource] = await Promise.all([readFile(source, 'utf8'), readFile(support, 'utf8')])
  const replacements = { __TEAM_ROOT__: root, __HOME__: home, __CHROME__: chrome }
  await writeFile(renderedScenario, renderTemplate(scenarioSource, replacements))
  await writeFile(renderedSupport, renderTemplate(supportSource, replacements))
  const vitestArgs = ['exec', 'vitest', 'run', '--config', 'vitest.web-stress.config.ts', 'apps/web/stress-tests/__external-agent-team-performance.stress.ts', '--reporter=verbose', ...process.argv.slice(2)]
  const options = { cwd: harness, env: { DSH_TEAM_COMMIT: teamCommit, DSH_HARNESS_COMMIT: harnessCommit } }
  try {
    await waitForExit(spawnInherited('corepack', ['pnpm', ...vitestArgs], options), 'corepack')
  } catch (error) {
    // Hosts without corepack on PATH still carry a standalone pnpm.
    if (error?.code !== 'ENOENT') throw error
    await waitForExit(spawnInherited('pnpm', vitestArgs, options), 'pnpm')
  }
} finally {
  await Promise.all([rm(renderedScenario, { force: true }), rm(renderedSupport, { force: true }), rm(temporary, { recursive: true, force: true })])
}
