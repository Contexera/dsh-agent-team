import { access, cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { harnessDir } from './harness-dir.mjs'
import { assertScreenshotEvidence, readScreenshots } from './browser-evidence.mjs'
import {
  aggregateTestSummaries,
  allowsPhaseMarker,
  buildSummary,
  formatLaneList,
  formatSummaryText,
  parseLaneContracts,
  parseRunnerArgs,
  planLaneBatches,
  resolveLanes,
} from './browser-runner.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const chrome = process.env.CHROME_PATH ?? '/usr/bin/google-chrome'
// No scenario sends external webhooks; an ephemeral port avoids fighting a running dsh web.
process.env.DSH_TEAM_WEBHOOK_PORT = process.env.DSH_TEAM_WEBHOOK_PORT ?? '0'
const artifacts = join(root, 'artifacts', 'browser')
const summaryPath = join(artifacts, 'summary.json')
const evidenceWidths = [1440, 390]

const { list, deep, fileFilters, vitestFlags, narrowed } = parseRunnerArgs(process.argv.slice(2))
const sourceDir = join(root, 'scripts', 'e2e')
const actualE2eFiles = (await readdir(sourceDir)).filter(name => name.endsWith('.e2e.ts')).sort()
const deepRequested = deep || fileFilters.some(token => token.includes('team-journey-deep'))
const allE2eFiles = actualE2eFiles.filter(name => deepRequested
  ? name !== 'team-journey.e2e.ts'
  : !name.endsWith('-deep.e2e.ts'))
const catalogText = await readFile(join(root, 'docs', 'development', 'e2e-lanes.md'), 'utf8')
const contracts = parseLaneContracts(catalogText)

if (list) {
  console.log(formatLaneList(deep ? allE2eFiles : actualE2eFiles, contracts))
  process.exit(0)
}

const { matchedE2eFiles, selectedLanes } = resolveLanes({
  allE2eFiles,
  fileFilters,
  contracts,
})
const scenarios = ['support.ts', ...matchedE2eFiles]
const mode = narrowed ? 'targeted' : 'full'
const parallelWorkers = Number.parseInt(process.env.DSH_E2E_MAX_WORKERS ?? '2', 10)
const scheduling = process.env.DSH_E2E_SCHEDULING ?? 'balanced'
const laneBatches = planLaneBatches(selectedLanes, {
  shard: mode === 'full' && vitestFlags.length === 0 && scheduling !== 'serial',
  maxWorkers: Number.isInteger(parallelWorkers) && parallelWorkers > 0 ? parallelWorkers : 2,
})

console.log(`[test:browser] mode=${mode} lanes=${selectedLanes.map(lane => lane.name).join(',')}`)
for (const lane of selectedLanes) {
  console.log(`[test:browser] contract(${lane.name}): ${lane.contract}`)
}
for (const batch of laneBatches) {
  console.log(`[test:browser] schedule=${batch.name} lanes=${batch.lanes.map(lane => lane.name).join(',')}`)
}

const temporary = await mkdtemp(join(tmpdir(), 'dsh-agent-team-browser-'))
const bundleTemplate = join(temporary, 'bundle-template', '@contexera', 'dsh-agent-team')
const phaseFile = join(temporary, 'scenario-phase.json')
const vitestReportFiles = []

const quote = value => value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")

const run = (command, args, cwd, env = process.env) => new Promise((resolveRun, reject) => {
  // Node can't spawn Windows .cmd shims directly.
  const child = process.platform === 'win32'
    ? spawn(`${command} ${args.join(' ')}`, { cwd, stdio: 'inherit', env, shell: true })
    : spawn(command, args, { cwd, stdio: 'inherit', env })
  child.once('error', reject)
  child.once('exit', code => code === 0 ? resolveRun() : reject(new Error(`${command} exited with ${code}`)))
})

const runPnpm = async (args, cwd, env = process.env) => {
  try {
    await run('corepack', ['pnpm', ...args], cwd, env)
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      await run('pnpm', args, cwd, env)
      return
    }
    throw error
  }
}

const stageBundleTemplate = async () => {
  const startedAt = Date.now()
  await mkdir(dirname(bundleTemplate), { recursive: true })
  // Match both separators: on Windows cp walks backslash paths.
  await cp(root, bundleTemplate, {
    recursive: true,
    filter: source => {
      const normalized = source.replaceAll('\\', '/')
      // .hoplite and .git hold agent-workspace state (runtime FIFOs kill fs.cp), and no installed bundle carries either.
      return !normalized.includes('/node_modules') && !normalized.includes('/src') && !normalized.includes('/artifacts') && !normalized.includes('/.hoplite')
        && !/\/\.git(\/|$)/.test(normalized)
    },
  })
  // Stage regular dependencies inside the bundle dir, as the production installer
  // would; the shared profiles/node_modules root is dsh-managed and rejects
  // foreign entries.
  const { dependencies } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  const bundleModules = join(bundleTemplate, 'node_modules')
  // The real template path is outside the Harness profile; reuse the certified checkout's package links.
  await mkdir(bundleModules, { recursive: true })
  await symlink(join(root, 'node_modules', '@deepseek-ai'), join(bundleModules, '@deepseek-ai'), 'junction')
  for (const name of Object.keys(dependencies)) {
    const target = join(bundleModules, ...name.split('/'))
    if (name === '@botiverse/oar') {
      // The engine library reaches its own runtime packages through the store
      // this profile does not have, and a copy would leave them unresolvable. A
      // link keeps the real path, so its dependencies resolve as they do here.
      await mkdir(dirname(target), { recursive: true })
      await symlink(join(root, 'node_modules', name), target, 'junction')
      continue
    }
    // No filter: the source root itself lives under node_modules, and store
    // packages never nest their own node_modules.
    await cp(join(root, 'node_modules', name), target, {
      recursive: true,
      dereference: true,
    })
  }
  console.log(`staged read-only bundle template once in ${Date.now() - startedAt}ms`)
}

const readJsonIfPresent = async path => {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

async function checkPreflight(state) {
  const webApp = join(harnessDir, 'apps/web/dist/index.html')
  for (const [path, permission, blocker] of [
    [webApp, constants.R_OK, `Missing built Harness web app at ${webApp}`],
    [chrome, constants.X_OK, `Missing executable Chrome at ${chrome} (set CHROME_PATH if installed elsewhere)`],
  ]) {
    try {
      await access(path, permission)
    } catch (error) {
      state.environmentBlocker = blocker
      throw error
    }
  }
}

async function stageScenarios(rendered) {
  await stageBundleTemplate()
  for (const scenario of scenarios) {
    const template = await readFile(join(sourceDir, scenario), 'utf8')
    const name = scenario === 'support.ts' ? '__external-agent-team-support.ts' : `__external-agent-team-${scenario}`
    const target = join(harnessDir, 'apps/web', 'tests', name)
    await writeFile(target, template
      .replaceAll('__TEAM_ROOT__', quote(root))
      .replace("= '__BUNDLE_TEMPLATE__'", () => `= '${quote(bundleTemplate)}'`)
      .replaceAll('__CHROME__', quote(chrome)))
    // Keep each completed write even if staging later fails; the fixture lives in Harness.
    rendered.set(scenario, target)
  }
}

async function runBatches(rendered, state) {
  for (const batch of laneBatches) {
    const startedAt = Date.now()
    const reportFile = join(temporary, `vitest-report-${batch.name}.json`)
    vitestReportFiles.push(reportFile)
    const files = batch.lanes
      .map(lane => rendered.get(lane.file).slice(harnessDir.length + 1).replaceAll('\\', '/'))
    const flags = [...vitestFlags, ...batch.vitestFlags]
    const env = { ...process.env }
    await rm(phaseFile, { force: true })
    // Parallel files would race to write the same scenario phase marker.
    if (allowsPhaseMarker(flags)) env.DSH_E2E_PHASE_FILE = phaseFile
    else delete env.DSH_E2E_PHASE_FILE

    let status = 'passed'
    try {
      await runPnpm([
        'exec', 'vitest', 'run', '--config', 'vitest.web.config.ts', ...files,
        '--reporter=verbose', '--reporter=json', `--outputFile.json=${reportFile}`, ...flags,
      ], harnessDir, env)
    } catch (error) {
      status = 'failed'
      state.failedBatch = batch.name
      throw error
    } finally {
      state.batches.push({
        name: batch.name, status, durationMs: Date.now() - startedAt, lanes: batch.lanes.map(lane => lane.name),
      })
    }
  }
}

async function collectEvidence() {
  if (!narrowed) {
    const count = await assertScreenshotEvidence(artifacts, evidenceWidths)
    console.log(`browser evidence: ${count} screenshots`)
    return count
  }

  const hasArtifacts = await access(artifacts).then(() => true, () => false)
  const count = hasArtifacts ? await assertScreenshotEvidence(artifacts, []) : 0
  console.log(`browser evidence (filtered): ${count} screenshots`)
  return count
}

async function readTestSummary() {
  const reports = await Promise.all(vitestReportFiles.map(readJsonIfPresent))
  return aggregateTestSummaries(reports.map(report => typeof report?.numTotalTests === 'number'
    ? { total: report.numTotalTests, passed: report.numPassedTests ?? 0, failed: report.numFailedTests ?? 0 }
    : null))
}

async function cleanupAndSummarize(rendered, phases, state) {
  const startedAt = Date.now()
  await Promise.all(Array.from(rendered.values(), path => rm(path, { force: true })))
  const phaseMarker = await readJsonIfPresent(phaseFile)
  const tests = await readTestSummary()
  if (state.failedPhase === null && state.screenshots === 0) {
    const existing = await readScreenshots(artifacts).catch(() => [])
    state.screenshots = existing.length
  }
  await rm(temporary, { recursive: true, force: true })
  phases.cleanup = Date.now() - startedAt

  const { failedPhase, error } = state
  const summary = buildSummary({
    status: failedPhase === null ? 'passed' : 'failed',
    mode,
    selectedLanes,
    phases,
    failedPhase,
    scenarioPhase: failedPhase === 'vitest' ? (phaseMarker?.phase ?? null) : null,
    tests,
    batches: state.batches,
    screenshots: state.screenshots,
    artifactPath: artifacts,
    environmentBlocker: state.environmentBlocker,
    error: error instanceof Error ? error.message : (error ? String(error) : null),
    failedBatch: state.failedBatch,
  })
  await mkdir(artifacts, { recursive: true })
  await writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  console.log(formatSummaryText(summary))
}

const rendered = new Map()
const phases = {}
const state = {
  failedPhase: null,
  failedBatch: null,
  environmentBlocker: null,
  screenshots: 0,
  batches: [],
  error: null,
}
let currentPhase = 'preflight'
try {
  // The run owns the artifact tree; clearing per batch would erase earlier evidence.
  await rm(artifacts, { recursive: true, force: true })
  await mkdir(artifacts, { recursive: true })

  const preflightStart = Date.now()
  await checkPreflight(state)
  phases.preflight = Date.now() - preflightStart

  currentPhase = 'staging'
  const stagingStart = Date.now()
  await stageScenarios(rendered)
  phases.staging = Date.now() - stagingStart

  currentPhase = 'vitest'
  const vitestStart = Date.now()
  try {
    await runBatches(rendered, state)
  } finally {
    phases.vitest = Date.now() - vitestStart
  }

  currentPhase = 'evidence'
  const evidenceStart = Date.now()
  state.screenshots = await collectEvidence()
  phases.evidence = Date.now() - evidenceStart
} catch (error) {
  state.failedPhase = currentPhase
  state.error = error
} finally {
  try {
    await cleanupAndSummarize(rendered, phases, state)
  } catch (error) {
    if (state.error === null) state.error = error
    else console.error('Cleanup error:', error)
  }
}

if (state.error !== null) throw state.error
