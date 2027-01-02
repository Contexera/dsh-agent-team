// Repeatable isolated upgrade acceptance script for #163 ticket 01 (item 1).
// Runs real 0.4.0 source (extracted via `git archive 70425200f74f9f002a5d1e29b41c45a69d50a6a9`)
// sequentially with current repository `src/` (never reading `lib/`) over real on-disk
// SQLite (`SqliteStorageBackend`) and on-disk YAML Host-row settings in temporary homes.
//
// Usage from repo root:
//   node --import tsx .scratch/active/member-extra-tools/materials/upgrade-acceptance.mjs
// Optional flag:
//   --keep-tmp   keep the temporary directory for post-run inspection

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import Group from '@deepseek-ai/cordis-plugin-group'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import AgentPreset from '@deepseek-ai/dsh-agent-preset'
import AgentPresetRegistry from '@deepseek-ai/dsh-agent-preset-registry'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import SessionStore from '@deepseek-ai/dsh-session-store'
import PersistedData from '@deepseek-ai/dsh-session-data-persisted'
import * as JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import { provideWorkingDirectoryFixture } from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineContentToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { ScriptedAdapter } from '../../../../packages/agent-team/tests/helpers/member-harness.ts'

const REPO_ROOT = resolve(import.meta.dirname, '../../../../')
const LEGACY_COMMIT = '70425200f74f9f002a5d1e29b41c45a69d50a6a9'
const HOST_ROW_NS = 'contexera-agent-team-host'
const KEEP_TMP = process.argv.includes('--keep-tmp')

// Guard: never allow two Hosts open simultaneously against the same temp home.
const activeHomes = new Set()

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

function readSqliteOperations(sqlitePath) {
  const db = new DatabaseSync(sqlitePath, { readOnly: true })
  try {
    const rows = db.prepare(
      'SELECT key, value FROM "u_agent_team_operations" ORDER BY rowid ASC',
    ).all()
    return rows.map((row) => ({
      key: String(row.key),
      value: JSON.parse(String(row.value)),
    }))
  } finally {
    db.close()
  }
}

async function readYamlRow(settingsPath) {
  if (!existsSync(settingsPath)) return {}
  const raw = await readFile(settingsPath, 'utf8')
  const parsed = parseYaml(raw)
  return parsed && typeof parsed === 'object' ? parsed : {}
}

async function writeYamlRow(settingsPath, row) {
  await mkdir(resolve(settingsPath, '..'), { recursive: true })
  await writeFile(settingsPath, stringifyYaml(row), 'utf8')
}

/**
 * Extract real 0.4.0 source from git commit into an isolated temp directory
 * and symlink repo `node_modules` so `node --import tsx` resolves peer deps
 * without touching the shared working tree or `lib/`.
 */
async function extractLegacySource(tempRoot) {
  const legacyDir = join(tempRoot, 'legacy-0.4.0')
  await mkdir(legacyDir, { recursive: true })
  const tarBuffer = execFileSync('git', ['archive', '--format=tar', LEGACY_COMMIT], {
    cwd: REPO_ROOT,
    maxBuffer: 100 * 1024 * 1024,
  })
  execFileSync('tar', ['-xf', '-'], {
    cwd: legacyDir,
    input: tarBuffer,
  })
  await symlink(join(REPO_ROOT, 'node_modules'), join(legacyDir, 'node_modules'), 'dir')
  return legacyDir
}

async function loadTeamModules(baseDir, label) {
  const srcRoot = join(baseDir, 'packages', 'agent-team', 'src')
  const load = (rel) => import(pathToFileURL(join(srcRoot, rel)).href)
  const [indexMod, ledgerMod, specMod, hostRowMod, sqliteMod] = await Promise.all([
    load('index.ts'),
    load('ledger.ts'),
    load('spec.ts'),
    load('host-row-settings.ts'),
    load('vendor/storage-sqlite/index.ts'),
  ])
  return {
    label,
    srcRoot,
    AgentTeam: indexMod.default,
    AgentTeamLedger: ledgerMod.AgentTeamLedger,
    AGENT_TEAM_RULES_VERSION: ledgerMod.AGENT_TEAM_RULES_VERSION,
    agentTeamDomainSpec: specMod.agentTeamDomainSpec,
    agentTeamOperationSchema: specMod.agentTeamOperationSchema,
    TEAM_HOST_ROW_SETTINGS_SCHEMA: hostRowMod.TEAM_HOST_ROW_SETTINGS_SCHEMA,
    planHostRowWrite: hostRowMod.planHostRowWrite,
    SqliteStorageBackend: sqliteMod.SqliteStorageBackend,
  }
}

/**
 * Boot one isolated Host (either real 0.4.0 or real current source) over
 * `<tempHome>/storages/agent_team.sqlite` and `<tempHome>/profiles/web/host-row.yml`.
 * Enforces strictly one active Host per `<tempHome>`.
 */
async function bootIsolatedHost({
  mods,
  tempHome,
  workspaceDir,
  sessionsDir,
  settingsPath,
  profileName = 'web',
  registeredTools = [],
}) {
  assert.equal(
    activeHomes.has(tempHome),
    false,
    `Refusing to boot a second Host concurrently on ${tempHome}`,
  )
  activeHomes.add(tempHome)

  const previousDshHome = process.env.DSH_HOME
  process.env.DSH_HOME = tempHome
  const sqlitePath = join(tempHome, 'storages', 'agent_team.sqlite')
  await mkdir(join(tempHome, 'storages'), { recursive: true })
  await mkdir(workspaceDir, { recursive: true })
  await mkdir(sessionsDir, { recursive: true })

  let ctx
  let facility
  let backend
  let closed = false

  const close = async () => {
    if (closed) return
    closed = true
    try {
      await ctx?.fiber.dispose()
    } finally {
      try {
        await facility?.closeAll()
      } finally {
        try {
          await backend?.close()
        } finally {
          if (previousDshHome === undefined) delete process.env.DSH_HOME
          else process.env.DSH_HOME = previousDshHome
          activeHomes.delete(tempHome)
        }
      }
    }
  }

  try {
    // Validate and parse the persisted YAML Host row using THIS version's real schema.
    const storedUserRow = await readYamlRow(settingsPath)
    const validatedConfig = mods.TEAM_HOST_ROW_SETTINGS_SCHEMA(structuredClone(storedUserRow))
    let revision = 1
    let currentUserRow = structuredClone(storedUserRow)

    ctx = new Context()
    ctx.baseUrl = pathToFileURL(REPO_ROOT).href + '/'
    await ctx.plugin(Loader)
    ctx.loader.builtins.include = Include
    ctx.loader.builtins.group = Group
    await ctx.plugin(LlmRuntime)
    ctx.llm.registerAdapter(['mock'], new ScriptedAdapter())
    await ctx.plugin(PersistedData)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjectionRegistry)
    provideWorkingDirectoryFixture(ctx)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolRegistry)
    await ctx.plugin(SkillRegistry)
    await ctx.plugin(AgentRegistry)
    await ctx.plugin(AgentLoop)
    ctx.provide('agentDefaultModel', {
      currentSelection: () => ({ provider: 'mock', model: 'mock' }),
    })
    ctx.provide('tokenMeter', {
      contextWindow: () => 200_000,
      estimate: () => 100,
      estimateText: () => 100,
      estimateMessage: () => 100,
      estimateTools: () => 100,
      meter: () => ({ total: 100 }),
    })
    await ctx.plugin(JsonlSessionPersistence, { root: sessionsDir })
    await ctx.plugin(AgentPresetRegistry, { default: 'team-member' })
    await ctx.plugin(AgentPreset, {
      id: 'team-member',
      plugins: [{ id: 'tool-registry-native', name: '@deepseek-ai/dsh-tool-registry-native' }],
    })

    // Register requested global extra tools before mounting Team Host.
    for (const toolName of registeredTools) {
      ctx.tools.register(defineContentToolFixture({
        name: toolName,
        description: `Fixture tool ${toolName}`,
        parameters: {},
        execute: async () => [{ type: 'text', text: `ok:${toolName}` }],
      }))
    }

    // Real on-disk SQLite backend in `<tempHome>/storages/agent_team.sqlite`.
    await ctx.plugin(Storage)
    backend = new mods.SqliteStorageBackend({ path: sqlitePath, journalMode: 'wal' })
    ctx.storage.backend.register('sqlite', backend)
    facility = new DomainFacility(ctx, { backend: 'sqlite', routes: {} })
    ctx.storage.mount('domain', facility)
    ctx.provide('storageDomain', facility)

    const workspaceId = WorkspaceId('workspace:upgrade-test')
    ctx.provide('workspaceRegistry', {
      get: (id) => (id === workspaceId
        ? { id, defaultEnvironmentId: `env:${id}`, attachSession: async () => {} }
        : undefined),
      list: () => [],
      environments: {
        get: (envId) => (envId === `env:${workspaceId}`
          ? { id: envId, resources: [{ kind: 'dir', path: workspaceDir }] }
          : undefined),
      },
    })

    // Provide profileContext + file-backed YAML settings service wired to THIS version's schema.
    ctx.provide('profileContext', {
      name: profileName,
      home: tempHome,
      dir: join(tempHome, 'profiles', profileName),
      patchPath: settingsPath,
      installAnchor: REPO_ROOT,
      cwd: workspaceDir,
      startedBundles: [],
      overlayPaths: [],
      telemetryDisabledEnv: '1',
    })

    const syncConfigVolatiles = (validated) => {
      const cfg = ctx.agentTeam?.config
      if (!cfg) return
      for (const [k, v] of Object.entries(validated)) {
        cfg[k] = v
      }
    }

    ctx.provide('settings', {
      configure: () => () => {},
      describe: () => [{
        ns: HOST_ROW_NS,
        revision,
        user: structuredClone(currentUserRow),
        value: structuredClone(currentUserRow),
      }],
      mutate: async (ns, ops, expectedRevision) => {
        if (ns !== HOST_ROW_NS) throw new Error(`unexpected settings ns: ${ns}`)
        if (expectedRevision !== undefined && expectedRevision !== revision) {
          const err = new Error(`settings conflict: expected ${expectedRevision}, actual ${revision}`)
          err.code = 'settings/conflict'
          err.details = { ns, expected: expectedRevision, actual: revision }
          throw err
        }
        const nextRow = structuredClone(currentUserRow)
        for (const op of ops) {
          if (op.op === 'set' && op.path.length === 1) {
            nextRow[op.path[0]] = structuredClone(op.value)
          } else if (op.op === 'unset' && op.path.length === 1) {
            delete nextRow[op.path[0]]
          } else {
            throw new Error(`unsupported op in test settings store: ${JSON.stringify(op)}`)
          }
        }
        // Validate through THIS version's real Host row schema before persisting to disk.
        const nextValidated = mods.TEAM_HOST_ROW_SETTINGS_SCHEMA(structuredClone(nextRow))
        await writeYamlRow(settingsPath, nextRow)
        currentUserRow = nextRow
        revision += 1
        syncConfigVolatiles(nextValidated)
        return { ns, revision, value: structuredClone(currentUserRow) }
      },
    })

    // Mount real AgentTeam Host from this version's source with the raw persisted YAML row;
    // Cordis resolves it through `mods.AgentTeam.Config` (TEAM_HOST_ROW_SETTINGS_SCHEMA).
    await ctx.plugin(mods.AgentTeam, structuredClone(storedUserRow))
    // Wait a tick for async boot initialization if needed, and ensure ledger is ready.
    await ctx.agentTeam.ready?.()

    return {
      ctx,
      workspaceId,
      sqlitePath,
      settingsPath,
      close,
    }
  } catch (err) {
    await close()
    throw err
  }
}

async function runSuiteA(tempRoot, legacyMods, currentMods) {
  console.log('\n=== Suite A: 0.4.0 -> current sequential upgrade across 4 legacy Host row samples ===')
  const samples = [
    {
      label: 'non-empty',
      initialRow: { extraToolGrants: ['legacy_shared_tool'] },
      registeredTools: ['legacy_shared_tool'],
      expectedNames: ['legacy_shared_tool'],
      expectedRegistered: true,
      expectKeyPresentOnDisk: true,
      expectedDiskValue: ['legacy_shared_tool'],
    },
    {
      label: 'explicit-empty',
      initialRow: { extraToolGrants: [] },
      registeredTools: ['legacy_shared_tool'],
      expectedNames: [],
      expectedRegistered: null,
      expectKeyPresentOnDisk: true,
      expectedDiskValue: [],
    },
    {
      label: 'unset',
      initialRow: {},
      registeredTools: ['legacy_shared_tool'],
      expectedNames: [],
      expectedRegistered: null,
      expectKeyPresentOnDisk: false,
      expectedDiskValue: undefined,
    },
    {
      label: 'unregistered',
      initialRow: { extraToolGrants: ['missing_legacy_tool'] },
      registeredTools: [],
      expectedNames: ['missing_legacy_tool'],
      expectedRegistered: false,
      expectKeyPresentOnDisk: true,
      expectedDiskValue: ['missing_legacy_tool'],
    },
  ]

  const results = []
  for (const sample of samples) {
    const sampleRoot = join(tempRoot, `suite-a-${sample.label}`)
    const tempHome = join(sampleRoot, 'dsh-home')
    const workspaceDir = join(sampleRoot, 'workspace')
    const sessionsDir = join(sampleRoot, 'sessions')
    const settingsPath = join(tempHome, 'profiles', 'web', 'host-row.yml')
    await writeYamlRow(settingsPath, sample.initialRow)

    // 1. Boot real 0.4.0 Host, add an old member + create an ordinary non-Team session file.
    const ordinarySessionPath = join(sessionsDir, 'ordinary-non-team-session.jsonl')
    const legacyHost = await bootIsolatedHost({
      mods: legacyMods,
      tempHome,
      workspaceDir,
      sessionsDir,
      settingsPath,
      registeredTools: sample.registeredTools,
    })
    let aliceId
    try {
      const added = await legacyHost.ctx.agentTeam.addMember({
        requestId: `legacy-add-${sample.label}`,
        workspaceId: legacyHost.workspaceId,
        handle: 'alice',
        description: `0.4.0 member (${sample.label})`,
        presetId: 'team-member',
        projectRefs: [],
        model: { provider: 'mock', model: 'mock' },
      })
      aliceId = added.status.member.memberId

      // Create an ordinary non-Team session artifact in the same temp home to verify it is untouched.
      await writeFile(
        ordinarySessionPath,
        JSON.stringify({ kind: 'ordinary-session', label: sample.label, tools: ['read_file'] }) + '\n',
        'utf8',
      )
    } finally {
      await legacyHost.close()
    }

    const ordinaryHashBefore = sha256File(ordinarySessionPath)
    const opsBefore = readSqliteOperations(join(tempHome, 'storages', 'agent_team.sqlite'))
    const v12Adopted = opsBefore.some(
      (op) => op.value.kind === 'team/rules-version-adopted' && op.value.data?.version === 12,
    )
    assert.equal(v12Adopted, true, `[${sample.label}] 0.4.0 should adopt rulesVersion 12`)

    // 2. Boot real current-source Host against the EXACT same tempHome & SQLite & YAML.
    const currentHost = await bootIsolatedHost({
      mods: currentMods,
      tempHome,
      workspaceDir,
      sessionsDir,
      settingsPath,
      registeredTools: sample.registeredTools,
    })
    try {
      const view = currentHost.ctx.agentTeam.extraToolGrantsForClient({})
      assert.equal(view.configId, '', `[${sample.label}] configId must stay empty on read/upgrade`)
      assert.deepEqual(
        view.grants.map((g) => g.name),
        sample.expectedNames,
        `[${sample.label}] grant names must be preserved`,
      )
      if (sample.expectedNames.length === 1) {
        assert.equal(view.grants[0].source, 'legacy-shared', `[${sample.label}] must stay legacy-shared`)
        assert.equal(
          view.grants[0].registered,
          sample.expectedRegistered,
          `[${sample.label}] registered flag mismatch`,
        )
      }

      // Old member must be intact.
      const members = currentHost.ctx.agentTeam.membersForClient({ workspaceId: currentHost.workspaceId })
      assert.equal(members.length, 1, `[${sample.label}] old member count`)
      assert.equal(members[0].member.memberId, aliceId, `[${sample.label}] old memberId preserved`)
      assert.equal(members[0].member.handle, 'alice', `[${sample.label}] old handle preserved`)
      assert.equal(
        members[0].member.description,
        `0.4.0 member (${sample.label})`,
        `[${sample.label}] old description preserved`,
      )

      // On-disk YAML must not have been silently mutated on startup/read.
      const diskRow = await readYamlRow(settingsPath)
      assert.equal(
        Object.hasOwn(diskRow, 'extraToolGrants'),
        sample.expectKeyPresentOnDisk,
        `[${sample.label}] extraToolGrants presence on disk`,
      )
      assert.deepEqual(
        diskRow.extraToolGrants,
        sample.expectedDiskValue,
        `[${sample.label}] extraToolGrants value on disk`,
      )
      assert.equal(
        Object.hasOwn(diskRow, 'extraToolGrantPool'),
        false,
        `[${sample.label}] extraToolGrantPool must not be written on read`,
      )

      // Ordinary non-Team session file must be byte-for-byte untouched.
      assert.equal(
        sha256File(ordinarySessionPath),
        ordinaryHashBefore,
        `[${sample.label}] ordinary session must be untouched`,
      )
    } finally {
      await currentHost.close()
    }

    const opsAfter = readSqliteOperations(join(tempHome, 'storages', 'agent_team.sqlite'))
    const v13Adopted = opsAfter.some(
      (op) => op.value.kind === 'team/rules-version-adopted' && op.value.data?.version === 13,
    )
    assert.equal(v13Adopted, true, `[${sample.label}] current source should adopt rulesVersion 13`)

    results.push({
      sample: sample.label,
      rulesBefore: 12,
      rulesAfter: 13,
      diskHasExtraToolGrants: sample.expectKeyPresentOnDisk,
      diskExtraToolGrants: sample.expectedDiskValue,
      configIdAfterRead: '',
      oldMemberPreserved: true,
      ordinarySessionUntouched: true,
    })
    console.log(
      `  [PASS] ${sample.label}: v12->v13, configId="", grants=${JSON.stringify(sample.expectedNames)}, diskKey=${sample.expectKeyPresentOnDisk}, member=alice preserved, ordinarySession=untouched`,
    )
  }

  // Verify real current planHostRowWrite preserves explicit [] vs unset.
  assert.equal(
    currentMods.planHostRowWrite({ extraToolGrants: [] }, { extraToolGrants: ['legacy_shared_tool'] }),
    undefined,
    'explicit empty [] must not be overwritten by carried legacy grants',
  )
  assert.deepEqual(
    currentMods.planHostRowWrite({}, { extraToolGrants: ['legacy_shared_tool'] }),
    { extraToolGrants: ['legacy_shared_tool'] },
    'unset extraToolGrants may carry legacy grants',
  )
  console.log('  [PASS] planHostRowWrite: explicit [] protected, unset carries legacy value')
  return results
}

async function runSuiteB(tempRoot, legacyMods, currentMods) {
  console.log('\n=== Suite B: v12->v13 upgrade with old member + new grants, 0.4.0 refusal (v12 marker & strict schema), and backup restore ===')
  const suiteRoot = join(tempRoot, 'suite-b-lifecycle')
  const tempHome = join(suiteRoot, 'dsh-home')
  const workspaceDir = join(suiteRoot, 'workspace')
  const sessionsDir = join(suiteRoot, 'sessions')
  const settingsPath = join(tempHome, 'profiles', 'web', 'host-row.yml')
  const sqlitePath = join(tempHome, 'storages', 'agent_team.sqlite')
  const backupDir = join(suiteRoot, 'backup-0.4.0')
  await mkdir(backupDir, { recursive: true })
  await writeYamlRow(settingsPath, { extraToolGrants: ['legacy_shared_tool'] })

  // Step 1: Real 0.4.0 Host creates old member `alice` with capabilities & legacy shared grant.
  let aliceId
  const legacy1 = await bootIsolatedHost({
    mods: legacyMods,
    tempHome,
    workspaceDir,
    sessionsDir,
    settingsPath,
    registeredTools: ['legacy_shared_tool', 'new_scoped_tool'],
  })
  try {
    assert.equal(legacyMods.AGENT_TEAM_RULES_VERSION, 12, '0.4.0 AGENT_TEAM_RULES_VERSION must be 12')
    const added = await legacy1.ctx.agentTeam.addMember({
      requestId: 'v040-add-alice',
      workspaceId: legacy1.workspaceId,
      handle: 'alice',
      description: 'created in 0.4.0',
      presetId: 'team-member',
      projectRefs: [],
      model: { provider: 'mock', model: 'mock' },
      capabilities: { tools: { allow: ['read_file'] } },
    })
    aliceId = added.status.member.memberId
    console.log(`  [STEP 1] 0.4.0 Host created member alice (${aliceId}) with capabilities & legacy_shared_tool`)
  } finally {
    await legacy1.close()
  }

  const opsV12 = readSqliteOperations(sqlitePath)
  assert.equal(
    opsV12.filter((o) => o.value.kind === 'team/rules-version-adopted').map((o) => o.value.data.version).at(-1),
    12,
    'SQLite should be at rules version 12 before upgrade',
  )

  // Step 2: Full backup of SQLite (and WAL/SHM if present) + YAML settings before upgrade.
  const backupSqlite = join(backupDir, 'agent_team.sqlite')
  const backupSettings = join(backupDir, 'host-row.yml')
  await copyFile(sqlitePath, backupSqlite)
  for (const suffix of ['-wal', '-shm']) {
    if (existsSync(sqlitePath + suffix)) {
      await copyFile(sqlitePath + suffix, backupSqlite + suffix)
    }
  }
  await copyFile(settingsPath, backupSettings)
  const backupSqliteHash = sha256File(backupSqlite)
  console.log(`  [STEP 2] Backed up 0.4.0 SQLite (${statSync(backupSqlite).size} bytes, sha256=${backupSqliteHash.slice(0, 12)}...) & host-row.yml`)

  // Step 3: Stage 1 upgrade (current source opens DB -> adopts rulesVersion 13, no new v13 member fields yet).
  const currentStage1 = await bootIsolatedHost({
    mods: currentMods,
    tempHome,
    workspaceDir,
    sessionsDir,
    settingsPath,
    registeredTools: ['legacy_shared_tool', 'new_scoped_tool'],
  })
  try {
    assert.equal(currentMods.AGENT_TEAM_RULES_VERSION, 13, 'current AGENT_TEAM_RULES_VERSION must be 13')
    const members = currentStage1.ctx.agentTeam.membersForClient({ workspaceId: currentStage1.workspaceId })
    assert.equal(members.length, 1)
    assert.equal(members[0].member.memberId, aliceId)
    assert.deepEqual(members[0].member.capabilities, { tools: { allow: ['read_file'] } })
    const grantsView = currentStage1.ctx.agentTeam.extraToolGrantsForClient({})
    assert.equal(grantsView.configId, '')
    assert.deepEqual(grantsView.grants.map((g) => g.name), ['legacy_shared_tool'])
  } finally {
    await currentStage1.close()
  }
  console.log('  [STEP 3a] Current source opened 0.4.0 SQLite -> upgraded v12->v13, preserved alice & legacy_shared_tool')

  // Step 3b: Real 0.4.0 rejects reading the v13 rules-version marker (both Ledger directly and full 0.4.0 AgentTeam Host)!
  let v12MarkerRefusalMessage = ''
  {
    const ctx = new Context()
    const backend = new legacyMods.SqliteStorageBackend({ path: sqlitePath, journalMode: 'wal' })
    let facility
    try {
      await ctx.plugin(Storage)
      ctx.storage.backend.register('sqlite', backend)
      facility = new DomainFacility(ctx, { backend: 'sqlite', routes: {} })
      const domain = await facility.open(legacyMods.agentTeamDomainSpec)
      const table = domain.table('operations')
      try {
        // Real 0.4.0 AgentTeamLedger (default rulesVersion = 12) MUST throw on v13 marker!
        new legacyMods.AgentTeamLedger(table)
        assert.fail('Expected 0.4.0 AgentTeamLedger to reject rules version 13 marker')
      } catch (err) {
        v12MarkerRefusalMessage = err instanceof Error ? err.message : String(err)
        assert.match(v12MarkerRefusalMessage, /adopted rules version 13, but this build implements up to 12/)
      }
    } finally {
      await facility?.closeAll()
      await ctx.fiber.dispose()
      await backend.close()
    }
  }
  let v12HostRefusalMessage = ''
  try {
    const refusedHost = await bootIsolatedHost({
      mods: legacyMods,
      tempHome,
      workspaceDir,
      sessionsDir,
      settingsPath,
      registeredTools: ['legacy_shared_tool'],
    })
    await refusedHost.close()
    assert.fail('Expected full 0.4.0 AgentTeam Host boot to fail on v13 marker')
  } catch (err) {
    v12HostRefusalMessage = err instanceof Error ? err.message : String(err)
    assert.match(v12HostRefusalMessage, /adopted rules version 13, but this build implements up to 12/)
  }
  console.log(`  [STEP 3b] [PASS] Real 0.4.0 Ledger & Host refused v13 marker: "${v12MarkerRefusalMessage}"`)

  // Step 4: Stage 2 upgrade — write new v13 per-member grant pool & member extraToolGrants (both updateMember on old alice and addMember for bob).
  let mintedGrantId
  let bobId
  const currentStage2 = await bootIsolatedHost({
    mods: currentMods,
    tempHome,
    workspaceDir,
    sessionsDir,
    settingsPath,
    registeredTools: ['legacy_shared_tool', 'new_scoped_tool'],
  })
  try {
    const before = currentStage2.ctx.agentTeam.extraToolGrantsForClient({})
    const approved = await currentStage2.ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: before.settingsFence,
      action: { kind: 'approve', name: 'new_scoped_tool' },
    })
    mintedGrantId = approved.mintedGrantId
    assert.ok(mintedGrantId, 'expected mintedGrantId')
    assert.notEqual(approved.configId, '', 'expected non-empty configId after first pool write')

    await currentStage2.ctx.agentTeam.updateMember({
      requestId: 'v13-grant-alice',
      memberId: aliceId,
      extraToolGrantIds: [mintedGrantId],
    })
    const addedBob = await currentStage2.ctx.agentTeam.addMember({
      requestId: 'v13-add-bob',
      workspaceId: currentStage2.workspaceId,
      handle: 'bob',
      description: 'created in v13 with personal grant',
      presetId: 'team-member',
      projectRefs: [],
      model: { provider: 'mock', model: 'mock' },
      extraToolGrantIds: [mintedGrantId],
    })
    bobId = addedBob.status.member.memberId

    const aliceMember = currentStage2.ctx.agentTeam
      .membersForClient({ workspaceId: currentStage2.workspaceId })
      .find((m) => m.member.memberId === aliceId).member
    const aliceResolved = currentStage2.ctx.agentTeam.resolveMemberExtraToolGrants(aliceMember)
    assert.deepEqual([...aliceResolved.legacyShared], ['legacy_shared_tool'])
    assert.deepEqual([...aliceResolved.scoped], ['new_scoped_tool'])
    assert.deepEqual(aliceMember.capabilities, { tools: { allow: ['read_file'] } })
    assert.equal(aliceMember.description, 'created in 0.4.0')

    const afterView = currentStage2.ctx.agentTeam.extraToolGrantsForClient({})
    const scopedEntry = afterView.grants.find((g) => g.name === 'new_scoped_tool')
    assert.equal(scopedEntry.source, 'pool-member')
    assert.deepEqual([...scopedEntry.assignedMemberIds].sort(), [aliceId, bobId].sort())
  } finally {
    await currentStage2.close()
  }
  console.log(`  [STEP 4a] [PASS] Current source saved v13 pool + assigned ${mintedGrantId} to old member alice & new member bob`)

  // Step 4b: Real 0.4.0 strict domain schema rejects the upgraded SQLite DB & raw v13 member rows!
  let strictDomainOpenError = ''
  let strictDomainOpenCause = ''
  {
    const ctx = new Context()
    const backend = new legacyMods.SqliteStorageBackend({ path: sqlitePath, journalMode: 'wal' })
    let facility
    try {
      await ctx.plugin(Storage)
      ctx.storage.backend.register('sqlite', backend)
      facility = new DomainFacility(ctx, { backend: 'sqlite', routes: {} })
      try {
        await facility.open(legacyMods.agentTeamDomainSpec)
        assert.fail('Expected 0.4.0 DomainFacility.open(agentTeamDomainSpec) to fail on v13 member rows')
      } catch (err) {
        strictDomainOpenError = err instanceof Error ? err.message : String(err)
        strictDomainOpenCause = err instanceof Error && err.cause !== undefined
          ? (err.cause instanceof Error ? err.cause.message : String(err.cause))
          : ''
        assert.match(strictDomainOpenError, /domain 'agent_team': stored record .* in table 'operations' does not match its schema/)
      }
    } finally {
      await facility?.closeAll()
      await ctx.fiber.dispose()
      await backend.close()
    }
  }
  console.log(`  [STEP 4b] [PASS] Real 0.4.0 DomainFacility.open(legacyDomainSpec) rejected v13 DB: "${strictDomainOpenError}"`)
  if (strictDomainOpenCause) {
    console.log(`            cause: ${strictDomainOpenCause.replace(/\s+/g, ' ').slice(0, 200)}`)
  }

  // Also parse the exact raw SQLite rows (alice update + bob add) with real 0.4.0 operations schema.
  const opsV13 = readSqliteOperations(sqlitePath)
  const aliceUpdateOp = opsV13.find((o) => o.value.kind === 'team/member-updated' && o.value.requestId === 'v13-grant-alice')
  const bobAddOp = opsV13.find((o) => o.value.kind === 'team/member-added' && o.value.requestId === 'v13-add-bob')
  assert.ok(aliceUpdateOp, 'expected v13 team/member-updated op in SQLite')
  assert.ok(bobAddOp, 'expected v13 team/member-added op in SQLite')

  const legacyOpSchema = legacyMods.agentTeamOperationSchema
  const parseAliceUpdate = legacyOpSchema.safeParse(aliceUpdateOp.value)
  const parseBobAdd = legacyOpSchema.safeParse(bobAddOp.value)
  assert.equal(parseAliceUpdate.success, false, '0.4.0 strict schema must reject v13 member-updated')
  assert.equal(parseBobAdd.success, false, '0.4.0 strict schema must reject v13 member-added')
  console.log(`  [STEP 4c] [PASS] Real 0.4.0 operations schema rejected raw SQLite rows: member-updated=${parseAliceUpdate.error.issues[0]?.message}, member-added=${parseBobAdd.error.issues[0]?.message}`)

  // Also check how real 0.4.0 TEAM_HOST_ROW_SETTINGS_SCHEMA handles upgraded YAML row containing extraToolGrantPool.
  const upgradedYaml = await readYamlRow(settingsPath)
  assert.ok(upgradedYaml.extraToolGrantPool, 'upgraded YAML must contain extraToolGrantPool')
  const parsedByLegacyRowSchema = legacyMods.TEAM_HOST_ROW_SETTINGS_SCHEMA(structuredClone(upgradedYaml))
  assert.deepEqual(parsedByLegacyRowSchema.extraToolGrants.get(), ['legacy_shared_tool'])
  console.log('  [STEP 4d] [INFO] Real 0.4.0 TEAM_HOST_ROW_SETTINGS_SCHEMA tolerated unknown extraToolGrantPool key while preserving extraToolGrants (refusal is enforced at SQLite ledger/schema layer)')

  // Step 5: Restore full 0.4.0 backup (SQLite + YAML) and verify real 0.4.0 Host boots, reads old member, and writes cleanly.
  for (const target of [sqlitePath, `${sqlitePath}-wal`, `${sqlitePath}-shm`, settingsPath]) {
    await rm(target, { force: true })
  }
  await copyFile(backupSqlite, sqlitePath)
  for (const suffix of ['-wal', '-shm']) {
    if (existsSync(backupSqlite + suffix)) {
      await copyFile(backupSqlite + suffix, sqlitePath + suffix)
    }
  }
  await copyFile(backupSettings, settingsPath)

  const restoredLegacy = await bootIsolatedHost({
    mods: legacyMods,
    tempHome,
    workspaceDir,
    sessionsDir,
    settingsPath,
    registeredTools: ['legacy_shared_tool'],
  })
  try {
    const members = restoredLegacy.ctx.agentTeam.membersForClient({ workspaceId: restoredLegacy.workspaceId })
    assert.deepEqual(restoredLegacy.ctx.agentTeam.config.extraToolGrants.get(), ['legacy_shared_tool'])
    assert.equal(Object.hasOwn(await readYamlRow(settingsPath), 'extraToolGrantPool'), false)
    assert.equal(members.length, 1, 'restored 0.4.0 DB should have only alice (no bob)')
    assert.equal(members[0].member.memberId, aliceId)
    assert.equal(members[0].member.handle, 'alice')
    assert.equal(members[0].member.description, 'created in 0.4.0')
    assert.deepEqual(members[0].member.capabilities, { tools: { allow: ['read_file'] } })
    assert.equal(members[0].member.state, 'enabled')

    // Verify 0.4.0 Host can still write after restore.
    await restoredLegacy.ctx.agentTeam.updateMember({
      requestId: 'v040-restored-edit-alice',
      memberId: aliceId,
      description: 'restored and writable in 0.4.0',
    })
    const addedCharlie = await restoredLegacy.ctx.agentTeam.addMember({
      requestId: 'v040-restored-add-charlie',
      workspaceId: restoredLegacy.workspaceId,
      handle: 'charlie',
      description: 'added after restore',
      presetId: 'team-member',
      projectRefs: [],
      model: { provider: 'mock', model: 'mock' },
    })
    assert.equal(addedCharlie.status.member.handle, 'charlie')
    const afterRestoreMembers = restoredLegacy.ctx.agentTeam.membersForClient({ workspaceId: restoredLegacy.workspaceId })
    assert.equal(afterRestoreMembers.length, 2)
  } finally {
    await restoredLegacy.close()
  }

  const opsRestored = readSqliteOperations(sqlitePath)
  const restoredVersions = opsRestored
    .filter((o) => o.value.kind === 'team/rules-version-adopted')
    .map((o) => o.value.data.version)
  assert.deepEqual(restoredVersions, [12], 'restored DB must remain at rulesVersion 12')
  console.log('  [STEP 5]  [PASS] Restored 0.4.0 backup: booted cleanly, alice intact, bob absent, rulesVersion=12, post-restore 0.4.0 writes succeeded')

  return {
    aliceId,
    bobId,
    mintedGrantId,
    v12MarkerRefusalMessage,
    v12HostRefusalMessage,
    strictDomainOpenError,
    aliceUpdateSchemaError: parseAliceUpdate.error.issues[0]?.message,
    bobAddSchemaError: parseBobAdd.error.issues[0]?.message,
    restoredRulesVersions: restoredVersions,
  }
}

async function main() {
  const tempRoot = await mkdtemp(join(tmpdir(), 'dsh-team-upgrade-acceptance-'))
  console.log(`Temp workspace: ${tempRoot}`)
  console.log(`Legacy baseline: git commit ${LEGACY_COMMIT}`)
  console.log(`Current source:  ${join(REPO_ROOT, 'packages/agent-team/src')}`)

  try {
    const legacyDir = await extractLegacySource(tempRoot)
    const [legacyMods, currentMods] = await Promise.all([
      loadTeamModules(legacyDir, '0.4.0'),
      loadTeamModules(REPO_ROOT, 'current-src'),
    ])
    console.log(
      `Loaded modules: 0.4.0 (rulesVersion=${legacyMods.AGENT_TEAM_RULES_VERSION}) & current-src (rulesVersion=${currentMods.AGENT_TEAM_RULES_VERSION})`,
    )

    const suiteA = await runSuiteA(tempRoot, legacyMods, currentMods)
    const suiteB = await runSuiteB(tempRoot, legacyMods, currentMods)

    console.log('\n=== SUMMARY ===')
    console.log(JSON.stringify({ ok: true, legacyCommit: LEGACY_COMMIT, suiteA, suiteB }, null, 2))
  } finally {
    if (KEEP_TMP) {
      console.log(`Kept temp directory (--keep-tmp): ${tempRoot}`)
    } else {
      await rm(tempRoot, { recursive: true, force: true })
    }
  }
}

main().catch((err) => {
  console.error('\n[FAIL]', err)
  process.exitCode = 1
})
