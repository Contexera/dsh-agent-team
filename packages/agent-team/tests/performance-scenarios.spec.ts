import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')
const script = 'scripts/team-performance/team-performance-baseline.ts'

describe('performance scenario contracts', () => {
  it('does not run without explicit opt-in', () => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', script], {
      cwd: root, encoding: 'utf8', env: { ...process.env, DSH_BENCH_TEAM: '0' }, timeout: 20_000,
    })
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toBe('')
    expect(result.stderr).toContain('Set DSH_BENCH_TEAM=1')
  })

  it('removes the temporary DSH homes after the ledger scenarios', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'team-ledger-bench-'))
    try {
      const result = spawnSync(process.execPath, ['--import', 'tsx', script], {
        cwd: root, encoding: 'utf8', timeout: 30_000,
        env: { ...process.env, TMPDIR: directory, TMP: directory, TEMP: directory,
          DSH_BENCH_TEAM: '1', DSH_BENCH_SAMPLES: '1', DSH_BENCH_WARMUPS: '0',
          DSH_BENCH_SCENARIOS: 'ledger-read-memory,ledger-replay-sqlite' },
      })
      expect(result.status, result.stderr).toBe(0)
      const summary = JSON.parse(result.stdout)
      try {
        expect(summary.sampleCount).toBe(2)
        expect((await readdir(directory)).filter(name => name.startsWith('dsh-agent-team-ledger-home-'))).toEqual([])
      } finally {
        await rm(summary.outputRoot, { recursive: true, force: true })
      }
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('rejects empty comparisons, unavailable metrics, and zero-to-positive regressions', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'team-compare-'))
    const metric = (value: number | null) => ({ summary: [{ scenario: 'probe', metrics: {
      elapsedMs: { count: value === null ? 0 : 1, p50: value, p95: value, p99: value },
    } }] })
    try {
      for (const [before, after, status] of [
        [metric(10), metric(10), 0], [metric(10), metric(20), 1], [metric(10), metric(null), 1],
        [metric(0), metric(20), 1], [{ summary: [] }, { summary: [] }, 1],
      ] as const) {
        await writeFile(join(directory, 'before.json'), JSON.stringify(before))
        await writeFile(join(directory, 'after.json'), JSON.stringify(after))
        const result = spawnSync(process.execPath, ['scripts/team-performance/compare-team-performance.mjs', '--json', '--max-regression', '20',
          join(directory, 'before.json'), join(directory, 'after.json')], { cwd: root, encoding: 'utf8' })
        expect(result.status, result.stderr).toBe(status)
      }
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('keys matrix results by case and fails on missing scenarios or metrics only when gating', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'team-compare-'))
    const metric = (value: number) => ({ count: 1, p50: value, p95: value, p99: value })
    const matrix = (cases: Array<{ threads: number; metrics: Record<string, unknown> }>) => ({ results: cases.map(({ threads, metrics }) => ({
      scenario: 'probe', threads, followers: 1, summary: { summary: [{ scenario: 'probe', metrics }] },
    })) })
    const compare = async (before: unknown, after: unknown, gate: boolean) => {
      await writeFile(join(directory, 'before.json'), JSON.stringify(before))
      await writeFile(join(directory, 'after.json'), JSON.stringify(after))
      const result = spawnSync(process.execPath, ['scripts/team-performance/compare-team-performance.mjs', '--json',
        ...(gate ? ['--max-regression=20'] : []), join(directory, 'before.json'), join(directory, 'after.json')], { cwd: root, encoding: 'utf8' })
      return { status: result.status, report: result.status === 2 ? null : JSON.parse(result.stdout) }
    }
    try {
      const matched = await compare(matrix([{ threads: 1, metrics: { elapsedMs: metric(10) } }, { threads: 20, metrics: { elapsedMs: metric(10) } }]),
        matrix([{ threads: 1, metrics: { elapsedMs: metric(11) } }, { threads: 20, metrics: { elapsedMs: metric(50) } }]), true)
      expect(matched.status).toBe(1)
      expect(matched.report.regressions.map((row: { key: string }) => row.key)).toEqual(['probe:20:1', 'probe:20:1', 'probe:20:1'])

      const missingCase = await compare(matrix([{ threads: 1, metrics: { elapsedMs: metric(10) } }, { threads: 20, metrics: { elapsedMs: metric(10) } }]),
        matrix([{ threads: 1, metrics: { elapsedMs: metric(10) } }]), true)
      expect(missingCase).toMatchObject({ status: 1, report: { missingInAfter: ['probe:20:1'], regressions: [] } })

      const missingMetric = await compare(matrix([{ threads: 1, metrics: { elapsedMs: metric(10), replyMs: metric(5) } }]),
        matrix([{ threads: 1, metrics: { elapsedMs: metric(10) } }]), true)
      expect(missingMetric).toMatchObject({ status: 1, report: { missingMetricsInAfter: [{ key: 'probe:1:1', metric: 'replyMs' }], missingMetricsInBefore: [] } })

      const ungated = await compare(matrix([{ threads: 1, metrics: { elapsedMs: metric(10) } }]), matrix([{ threads: 1, metrics: { elapsedMs: metric(100) } }]), false)
      expect(ungated).toMatchObject({ status: 0, report: { maxRegressionPercent: null, regressions: [] } })

      for (const args of [['only-one.json'], ['--max-regression', '-1', 'a.json', 'b.json'], ['--max-regression', 'a.json', 'b.json']]) {
        expect(spawnSync(process.execPath, ['scripts/team-performance/compare-team-performance.mjs', ...args], { cwd: root, encoding: 'utf8' }).status).toBe(2)
      }
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('records fresh-process boot and real cold/warm Team tool replies', async () => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', script], {
      cwd: root, encoding: 'utf8', timeout: 30_000,
      env: { ...process.env, DSH_BENCH_TEAM: '1', DSH_BENCH_SAMPLES: '1', DSH_BENCH_WARMUPS: '0',
        DSH_BENCH_SCENARIOS: 'host-boot,collaboration-agent-turn,collaboration-fanout', DSH_BENCH_THREADS: '20', DSH_BENCH_FOLLOWERS: '1' },
    })
    expect(result.status, result.stderr).toBe(0)
    const summary = JSON.parse(result.stdout)
    expect(summary.sampleCount).toBe(3)
    const directory = resolve(summary.outputRoot)
    expect(directory.startsWith(join(root, 'artifacts/team-perf/runs/'))).toBe(true)
    try {
      const samples = (await readFile(join(directory, 'samples.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line))
      const fanout = samples.find(sample => sample.scenario === 'collaboration-fanout')
      expect(fanout.counters).toMatchObject({ unreadThreads: 20, notificationDispatches: 2, expectedDispatches: 2 })
      const boot = samples.find(sample => sample.scenario === 'host-boot')
      expect(boot.counters).toMatchObject({ bootMembers: 0, restoredMembers: 2 })
      expect(boot.stages.processToHostReadyMs).toBeGreaterThan(boot.stages.hostBootMs)
      expect(boot.stages.restoreActivationMs).toBeGreaterThan(0)
      const collaboration = samples.find(sample => sample.scenario === 'collaboration-agent-turn')
      expect(collaboration.counters).toMatchObject({ reads: 2, replies: 2, modelRequests: 6 })
      expect(collaboration.workload.response).toBe('team-tool-read-reply')
      for (const prefix of ['', 'warm']) {
        const key = (name: string) => prefix === '' ? name : prefix + name[0]!.toUpperCase() + name.slice(1)
        for (const name of ['noticeMessageId', 'turnId', 'readCallId', 'replyCallId', 'readOperationId', 'replyOperationId']) {
          expect(collaboration.ids[key(name)]).toBeTypeOf('string')
        }
        expect(collaboration.stages[key('triggerToAgentIdleMs')]).toBeGreaterThanOrEqual(collaboration.stages[key('triggerToReplyCommittedMs')])
      }
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('keeps warmups out of samples.jsonl and writes the shared sample fields in schema order', async () => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', script], {
      cwd: root, encoding: 'utf8', timeout: 30_000,
      env: { ...process.env, DSH_BENCH_TEAM: '1', DSH_BENCH_SAMPLES: '2', DSH_BENCH_WARMUPS: '1', DSH_BENCH_SCENARIOS: 'session-fold', DSH_BENCH_SESSION_EVENTS: '20' },
    })
    expect(result.status, result.stderr).toBe(0)
    const summary = JSON.parse(result.stdout)
    const directory = resolve(summary.outputRoot)
    try {
      expect(summary).toMatchObject({ sampleCount: 2, warmupsPerScenario: 1, scenarios: ['session-fold'] })
      const samples = (await readFile(join(directory, 'samples.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line))
      expect(samples.map(sample => [sample.sample, sample.phase])).toEqual([[1, 'measure'], [2, 'measure']])
      expect(Object.keys(samples[0])).toEqual(['runId', 'scenario', 'sample', 'phase', 'startedAt', 'teamCommit', 'harnessCommit', 'node', 'workload', 'stages', 'ids', 'counters'])
      expect(samples[0]).toMatchObject({ runId: summary.runId, scenario: 'session-fold', teamCommit: summary.commits.team, node: process.version })
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it.each([
    [{ DSH_BENCH_SAMPLES: '0' }, 'DSH_BENCH_SAMPLES must be a positive integer'],
    [{ DSH_BENCH_WARMUPS: '-1' }, 'DSH_BENCH_WARMUPS must be a non-negative integer'],
    [{ DSH_BENCH_MEMBERS: '1.5' }, 'DSH_BENCH_MEMBERS must be an integer >= 2'],
    [{ DSH_BENCH_SESSION_COMPRESSION: 'gzip' }, 'DSH_BENCH_SESSION_COMPRESSION must be zstd or none'],
    [{ DSH_BENCH_SCENARIOS: 'session-fold,host-bot' }, 'Unknown DSH_BENCH_SCENARIOS entry: host-bot'],
  ])('rejects an invalid setting before any run starts: %o', (settings, message) => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', script], {
      cwd: root, encoding: 'utf8', timeout: 30_000, env: { ...process.env, DSH_BENCH_TEAM: '1', ...settings },
    })
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain(message)
    expect(result.stdout).toBe('')
  })
})
