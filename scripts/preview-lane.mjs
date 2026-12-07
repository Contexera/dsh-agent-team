import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { harnessDir } from './harness-dir.mjs'
import { renderTemplate, spawnInherited, waitForExit } from './harness-staging.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Stage one preview template as a Harness web e2e test and run it until the
 * operator stops it. The previews never finish on their own, so a SIGTERM
 * exit (null or 143) is the normal way out, not a failure.
 */
export async function runPreviewLane({ label, template, testName, snapshot }) {
  const temporary = await mkdtemp(join(tmpdir(), `dsh-agent-team-${label.replaceAll(' ', '-').toLowerCase()}-`))
  const test = `apps/web/tests/${testName}`
  try {
    await access(join(harnessDir, 'apps/web/dist/index.html'), constants.R_OK)
    const source = await readFile(join(root, 'scripts', template), 'utf8')
    await writeFile(join(harnessDir, test), renderTemplate(source, { __TEAM_ROOT__: root, __HOME__: join(temporary, 'home') }))
    const child = spawnInherited('corepack', ['pnpm', 'exec', 'vitest', 'run', '--config', 'vitest.web.config.ts', test, '--reporter=verbose'], {
      cwd: harnessDir, env: { DSH_SNAPSHOT: snapshot },
    })
    const stop = () => { child.kill('SIGTERM') }
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
    await waitForExit(child, label, code => code === 0 || code === null || code === 143)
  } finally {
    await rm(join(harnessDir, test), { force: true })
    await rm(temporary, { recursive: true, force: true })
  }
}
