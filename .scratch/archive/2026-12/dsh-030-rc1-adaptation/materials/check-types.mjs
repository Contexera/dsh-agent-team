// Run from the prepared Team copy. Keep checks independent so a Host error
// cannot hide Client failures. Sort by diagnostic, ignoring changes to line numbers.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const { harnessDir } = await import(pathToFileURL(join(root, 'scripts/harness-dir.mjs')))
const projects = ['packages/agent-team', 'packages/tool-agent-team', 'packages/client-agent-team', 'tsconfig.scripts.json']
const tsc = resolve('node_modules/typescript/bin/tsc')
const config = readFileSync('tsconfig.types.json', 'utf8').split('\n')[0]
const version = JSON.parse(readFileSync(join(harnessDir, 'package.json'), 'utf8')).version
const selected = config.match(/against (.+) - edit/)?.[1]
if (!selected || resolve(selected) !== harnessDir) throw Error('Run scripts/sync-paths.mjs against the selected Harness first.')
const generated = ['host', 'remote-client'].every(name => existsSync('packages/agent-team/lib/typert.' + name + '.d.ts'))
if (!generated) console.error('Typert declarations missing. Expect cascading Remote errors. Recheck after generation.')
for (const file of [tsc,
  join(harnessDir, 'packages/client/ui-sidebar/lib/types/client/index.d.ts'),
  join(harnessDir, 'packages/core/session/lib/types/index.d.ts')]) {
  if (!existsSync(file)) throw Error('Missing prerequisite ' + file)
}
console.error('DSH', version, harnessDir)
const diagnostics = new Set()
for (const project of projects) {
  const run = spawnSync(process.execPath, [tsc, '-p', project, '--noEmit', '--pretty', 'false'], {
    encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  })
  if (run.error) throw run.error
  if (run.stderr) process.stderr.write(run.stderr)
  const rows = run.stdout.split(/\r?\n/).filter(line => /^(?:.+\(\d+,\d+\): )?error TS\d+:/.test(line))
  if (run.status === null || (run.status !== 0 && rows.length === 0)) {
    throw Error(project + ' failed before reporting diagnostics. ' + run.stdout.slice(0, 500))
  }
  console.error(project, rows.length)
  for (const row of rows) diagnostics.add(row
    .replaceAll(harnessDir + '/', '<Harness>/')
    .replaceAll(root + '/', '<Team>/')
    .replace(/\(\d+,\d+\): error (TS\d+): /, '\t$1\t'))
}
for (const row of [...diagnostics].sort()) console.log(row)
console.error('Unique file / code / message combinations', diagnostics.size)
process.exitCode = generated ? (diagnostics.size ? 1 : 0) : 2
