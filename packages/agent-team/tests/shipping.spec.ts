import { createRequire } from 'node:module'
import { readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { applyEntryPatches } from '@deepseek-ai/cordis-plugin-include'
import { loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import * as Persona from '@deepseek-ai/dsh-persona'
import { createScope } from '@deepseek-ai/dsh-scope'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import Projections from '@deepseek-ai/dsh-session-projection'
import SystemPrompt, { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import { HUMAN_PROFILE_SETTINGS_SCHEMA } from '../src/human-profile.ts'
import { HUMAN_PROFILE_SETTINGS_NAMESPACE } from '../src/human-settings.ts'
import { TEAM_HOST_ROW_SETTINGS_SCHEMA } from '../src/index.ts'
import { AGENT_TEAM_TOOL_NAMES } from '../src/member-tool-policy.ts'
import { dshPeerRanges } from '../../../scripts/dsh-peers.mjs'
import { teamTools } from '../../tool-agent-team/tests/render-text.ts'

const root = resolve(import.meta.dirname, '../../../')

// The shipped bundle patch stack resolves against the SAME harness checkout
// the rest of the build uses (env override for certification rounds, then the
// .generated-harness marker, then the daily sibling) — never a hardcoded
// name, or a compat round would sweep the daily checkout's rows instead of
// the candidate's.
async function shippedHarnessName(): Promise<string> {
  const marker = resolve(root, '.generated-harness')
  try {
    return process.env.DSH_HARNESS_DIR?.trim() || (await readFile(marker, 'utf8')).trim() || 'deepseek-harness'
  } catch {
    return process.env.DSH_HARNESS_DIR?.trim() || 'deepseek-harness'
  }
}

// The persona is injected into every Member turn and ships to every user, so its
// size is a reviewed budget rather than a measurement: raising this number is a
// deliberate act in the same change that edits the text. Silent accretion is what
// this test exists to stop. The 2026-09-14 markdown rewrite (communication
// discipline, Decision-needed template removed, progress nudges deleted in the
// same change) moved the reviewed size up once, with headroom for wording that
// earns its characters. The 2026-09-15 Thread entry/re-entry rule moved it up
// again on the operator's instruction, to stop leaving every wording-only
// improvement squeezed into the last few characters. The 2026-10-29 naming
// rule moved it up again on the operator's instruction: a Member named in
// prose is not a mention, because a stray `@` inside an example or a roster
// delivers that Message and interrupts Members who need not act on it. The
// 2026-11-09 unfollow guidance moved it up again on the operator's instruction,
// to 20000: the text had been squeezed to seven characters of headroom, so the
// next wording change would have been a budget decision rather than an edit.
const PERSONA_CHARACTER_BUDGET = 20000

// The manager's persona is a second reviewed budget, separate from the Member
// one because it ships in the isolated `team-manager` preset. It moved from
// 4000 to 4500 by the accountable reviewer's decision in the 2026-11-16 review: the
// text had been squeezed to 17 characters of headroom, and the last wording
// change lost a qualifier ("Do not poll status repeatedly") to fit. The body
// need not use the room; the point is that the next wording fix is an edit
// rather than a budget decision.
const MANAGER_PERSONA_CHARACTER_BUDGET = 4500

/** Every shipped row id, whatever its role, carries the published scope prefix; the rename this guards left none behind. */
const ROW_ID_PREFIX = 'contexera-agent-team-'

/**
 * The offset of the `- id:` line that opens the row declaring `name`, or -1.
 * Locating rows by the package they mount keeps these assertions about the
 * SHAPE of the patch — which rows exist, in what order, under what group —
 * rather than about row ids, which are an implementation detail of the same
 * rename that the prefix assertion above already covers.
 */
function rowStartByName(patch: string, name: string): number {
  const at = patch.indexOf(`name: '${name}'`)
  if (at < 0) return -1
  return patch.lastIndexOf('- id: ', at)
}

function teamMemberPresetText(patch: string): string {
  // A Windows checkout ends text lines with CRLF. Every assertion below reads
  // logical YAML lines, so fold the endings once here rather than making each
  // pattern absorb a platform-specific '\r'.
  const text = patch.replaceAll('\r\n', '\n')
  const start = rowStartByName(text, '@deepseek-ai/dsh-agent-preset')
  const firstName = text.indexOf("name: '@deepseek-ai/dsh-agent-preset'", start)
  const nextName = firstName < 0 ? -1 : text.indexOf("name: '@deepseek-ai/dsh-agent-preset'", firstName + 1)
  const nextPreset = nextName < 0 ? -1 : text.lastIndexOf('- id: ', nextName)
  const host = rowStartByName(text, '@contexera/dsh-agent-team/host')
  const end = nextPreset >= 0 ? nextPreset : host
  return start >= 0 && end > start ? text.slice(start, end) : ''
}

function teamManagerPresetText(patch: string): string {
  const text = patch.replaceAll('\r\n', '\n')
  const id = text.indexOf('id: team-manager')
  const start = id < 0 ? -1 : text.lastIndexOf('- id: ', id)
  const end = rowStartByName(text, '@contexera/dsh-agent-team/host')
  return start >= 0 && end > start ? text.slice(start, end) : ''
}

/**
 * The exact Team tool names the `only:` list of one preset's Team tools row
 * declares, in shipped order. The list is what reaches the model, so it is
 * asserted rather than assumed: a preset that drifts from the surface it claims
 * must fail here instead of silently widening or narrowing a Session.
 */
function teamToolsOnlyList(preset: string): string[] {
  const text = preset.replaceAll('\r\n', '\n')
  const rowAt = text.indexOf("name: '@contexera/dsh-agent-team/tools'")
  const onlyAt = rowAt < 0 ? -1 : text.indexOf('only:', rowAt)
  if (onlyAt < 0) return []
  const names: string[] = []
  for (const line of text.slice(onlyAt + 'only:'.length).split('\n')) {
    // The list opens on the next line, so blank lines before the first item are
    // layout rather than the end of the list; the first line that is neither
    // blank nor an item is.
    if (line.trim() === '') continue
    const item = /^\s+- (\S+)\s*$/.exec(line)
    if (item === null || item[1] === undefined) break
    names.push(item[1])
  }
  return names
}

function personaInstructionText(preset: string): string {
  const lines = preset.replaceAll('\r\n', '\n').split('\n')
  const blocks: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const key = /^(\s*)(?:prefix|suffix):\s*\|-?\s*$/.exec(lines[index] ?? '')
    if (key === null || key[1] === undefined) continue
    const keyIndent = key[1].length
    const body: string[] = []
    let contentIndent = -1
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      const line = lines[cursor]
      if (line === undefined) break
      if (line.trim() === '') {
        body.push('')
        continue
      }
      const indent = line.length - line.trimStart().length
      if (indent <= keyIndent) break
      if (contentIndent === -1) contentIndent = indent
      body.push(line.slice(contentIndent))
    }
    blocks.push(body.join('\n').replace(/\n+$/, ''))
  }
  return blocks.join('')
}

describe('Agent Team shipping contract', () => {
  it('mounts the webhook ingress without naming a module Harness protects', async () => {
    const [patch, manifest] = await Promise.all([
      readFile(resolve(root, 'cordis.patch.yml'), 'utf8'),
      readFile(resolve(root, 'package.json'), 'utf8'),
    ])
    // Harness's plugin manager holds a set of protected modules — its web server,
    // plugin manager, API gateway, client module host, and their kin — and refuses
    // to disable a bundle that names one of them (`management-required`). A row
    // here would therefore cost the runtime toggle an operator uses, and that set
    // changes between Harness versions, so this bundle names no Harness module at
    // all: the entry mounts its own listener under its own row instead
    // (packages/agent-team/src/webhook-ingress.ts).
    const rowNames = [...patch.matchAll(/^ {4,8}name: '([^']+)'$/gm)].map(match => match[1]!)
    expect(rowNames.length).toBeGreaterThan(0)
    expect(rowNames.filter(name => name.startsWith('@deepseek-ai/'))).toEqual([])
    const start = rowStartByName(patch, '@contexera/dsh-agent-team/webhook-ingress')
    expect(start, 'the ingress row is part of the composition').toBeGreaterThanOrEqual(0)
    expect(patch.slice(start, start + 600), 'and it owns the realm its listener serves from')
      .toMatch(/isolate:\s*\n\s+webServer: true/)
    // The listener package is still what the row mounts, so it stays a peer.
    const peer = (JSON.parse(manifest) as { peerDependencies: Record<string, string> }).peerDependencies
    expect(peer['@deepseek-ai/dsh-host-webserver']).toBeDefined()
  })

  it('ships an opt-in Host patch and one explicit team-member preset', async () => {
    const [patch, manifestText] = await Promise.all([
      readFile(resolve(root, 'cordis.patch.yml'), 'utf8'),
      readFile(resolve(root, 'package.json'), 'utf8'),
    ])
    const preset = teamMemberPresetText(patch)
    expect(preset).toContain("name: '@deepseek-ai/dsh-agent-preset'")
    // Every LOADER row (4- or 8-space `- id:`) is a Team row and carries the
    // published scope prefix; deeper `- id:` lines are plugin entries inside a
    // preset's config, not loader rows. This is the rename's whole invariant,
    // asserted over the document instead of at one hardcoded id.
    const loaderRowIds = [...patch.matchAll(/^ {4,8}- id: (.+)$/gm)].map(match => match[1]!.trim())
    expect(loaderRowIds.length).toBeGreaterThan(0)
    expect(loaderRowIds.every(id => id.startsWith(ROW_ID_PREFIX))).toBe(true)
    expect(patch).not.toContain('wowyuarm')
    expect(patch).toContain("name: '@deepseek-ai/dsh-agent-preset-registry'")
    expect(patch).toContain('default: team-member')
    expect(patch).toContain('id: team-member')
    expect(patch).toContain('agentPresets: true')
    expect(patch).toContain("name: '@contexera/dsh-agent-team/host'")
    expect(patch).toContain("name: '@contexera/dsh-agent-team'")
    // The upstream registry row must stay gone: the Harness line after rc.2
    // removes `@deepseek-ai/dsh-invariants` wholesale, and the companion now
    // validates the ledger from its own fiber (src/invariant.ts).
    expect(patch).not.toContain("name: '@deepseek-ai/dsh-invariants'")
    expect(patch).toContain("name: '@contexera/dsh-agent-team/invariant'")
    // Team owns its SQLite backend and DomainFacility instead of changing
    // the Host's global storage-domain route. Bundle toggling must not
    // rebuild unrelated storage consumers.
    // Simulate the real layer stack because insert blocks append rather than
    // override; duplicate shipped ids would fail the boot sweep.
    expect(patch).not.toContain('sqlite-backend')
    expect(patch).not.toContain('storageDomain:')
    expect(patch).not.toContain('@deepseek-ai/dsh-storage-sqlite')
    const { data: composed } = applyEntryPatches([], [
      // rc.1 moved the storage rows from web-app into the base bundle; the
      // real layer stack is base → web-app → this bundle. The stack resolves
      // against the harness checkout this run was generated against, so a
      // certification round sweeps the CANDIDATE's rows, not the daily ones.
      ...loadOverlayPatches('shipping contract', resolve(root, `../${await shippedHarnessName()}/packages/bundle/base/cordis.patch.yml`)),
      ...loadOverlayPatches('shipping contract', resolve(root, `../${await shippedHarnessName()}/packages/bundle/web-app/cordis.patch.yml`)),
      ...loadOverlayPatches('shipping contract', resolve(root, 'cordis.patch.yml')),
    ], () => {})
    const ids = composed.map(entry => entry.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(composed.find(entry => entry.id === 'storage-domain')?.config).toEqual({ backend: 'json' })
    expect(patch).not.toContain('dsh-tool-agent-team')
    // The Human profile rides the Host row's own Config, and the settings
    // namespace IS that row's id: a form, a write, and the profile-document
    // patch all address it by the constant, so the two must not drift.
    // The row also has to stay the isolating group's nested row — a second
    // top-level row with this id duplicates it and fails the boot sweep.
    // The group is found by its own row id: `cordis:group` is also the name of
    // a nested row inside it, and the group's `name:` is unquoted YAML.
    const scopeStart = patch.indexOf(`- id: ${ROW_ID_PREFIX}scope`)
    const scopeEnd = rowStartByName(patch, '@contexera/dsh-agent-team')
    expect(scopeStart).toBeGreaterThanOrEqual(0)
    expect(scopeEnd).toBeGreaterThan(scopeStart)
    expect(patch.slice(scopeStart, scopeEnd)).toMatch(new RegExp(`^ {8}- id: ${HUMAN_PROFILE_SETTINGS_NAMESPACE}$`, 'm'))
    // The composition mounts it as that group's nested row, with no `config`
    // of its own: the schema defaults are the profile until the Human edits it.
    const scopeGroup = composed.find(entry => entry.id === `${ROW_ID_PREFIX}scope`)
    const nestedRows = (Array.isArray(scopeGroup?.config) ? scopeGroup.config : []) as { id?: string; name?: string; config?: unknown }[]
    const hostRow = nestedRows.find(entry => entry.id === HUMAN_PROFILE_SETTINGS_NAMESPACE)
    expect(hostRow?.name).toBe('@contexera/dsh-agent-team/host')
    expect(hostRow?.config).toBeUndefined()
    // Both fields must be volatile: rc.1 derives one settings form per ACTIVE
    // plugin instance from that instance's Config schema, and a non-volatile
    // field yields no form at all while a write to it throws. This is the
    // precondition of the derivation, asserted on the schema the Host ships.
    const profileFields = HUMAN_PROFILE_SETTINGS_SCHEMA.dict ?? {}
    expect(profileFields.name?.meta.volatile).toBe(true)
    expect(profileFields.avatarRef?.meta.volatile).toBe(true)
    // The row carries the profile, the wake-swap thresholds, and the hard
    // compaction boundary: the context engine's own knobs are gone, so a
    // deployment's stale `gate`/`jev` values pass through the non-strict
    // schema without becoming settings fields. Each threshold group is one
    // volatile node, so a write lands without a remount and the settings
    // service can derive it at all.
    const rowFields = TEAM_HOST_ROW_SETTINGS_SCHEMA.dict ?? {}
    expect(Object.keys(rowFields).sort()).toEqual(['avatarRef', 'extraToolGrantPool', 'extraToolGrants', 'memberCompaction', 'name', 'sidebarOrder', 'wakeRecycle', 'webhook', 'worker'])
    expect(rowFields.wakeRecycle?.meta.volatile).toBe(true)
    expect(Object.keys(rowFields.wakeRecycle?.dict ?? {}).sort()).toEqual(['enabled', 'idleMs', 'maxEvents', 'minContextTokens'])
    expect(Object.values(rowFields.wakeRecycle?.dict ?? {}).every(child => child.meta.default !== undefined)).toBe(true)
    // The experimental Worker switch is volatile for the same reason every
    // other group is: flipping it must reach the running Host without a remount.
    expect(rowFields.worker?.meta.volatile).toBe(true)
    expect(Object.keys(rowFields.worker?.dict ?? {}).sort()).toEqual(['defaultEngine', 'enabled', 'engines', 'timeoutMs'])
    expect(Object.values(rowFields.worker?.dict ?? {}).every(child => child.meta.default !== undefined)).toBe(true)
    expect(rowFields.memberCompaction?.meta.volatile).toBe(true)
    expect(Object.keys(rowFields.memberCompaction?.dict ?? {}).sort()).toEqual(['enabled', 'tokens'])
    expect(Object.values(rowFields.memberCompaction?.dict ?? {}).every(child => child.meta.default !== undefined)).toBe(true)
    // The sidebar order is the Human's own presentation, not a Team fact, so it
    // rides the same row and must stay volatile for a drag to reach the Host.
    expect(rowFields.sidebarOrder?.meta.volatile).toBe(true)
    expect(Object.keys(rowFields.sidebarOrder?.dict ?? {}).sort()).toEqual(['lists', 'version'])
    expect(Object.values(rowFields.sidebarOrder?.dict ?? {}).every(child => child.meta.default !== undefined)).toBe(true)
    // The webhook entry's public address is deployment, not Team fact: it is a
    // volatile group on the same row, and its only field defaults to "unset".
    expect(rowFields.webhook?.meta.volatile).toBe(true)
    expect(Object.keys(rowFields.webhook?.dict ?? {}).sort()).toEqual(['publicOrigin'])
    expect(rowFields.webhook?.dict?.publicOrigin?.meta.default).toBe('')
    // Profile-wide extra tool names are one volatile leaf list: a save reaches
    // running Hosts without a remount and the next Member turn reads it.
    expect(rowFields.extraToolGrants?.meta.volatile).toBe(true)
    expect(rowFields.extraToolGrants?.meta.default).toEqual([])

    expect(preset).toContain("name: '@contexera/dsh-agent-team/tools'")
    expect(preset).toContain("name: '@deepseek-ai/dsh-tool-registry-native'")
    expect(preset).toContain("name: '@contexera/dsh-agent-team/member-context'")
    expect(preset).toContain("name: '@contexera/dsh-agent-team/workspace-rules-context'")
    expect(preset).toContain("name: '@deepseek-ai/dsh-command-compact'")
    // Every lib directory that can enter the pack must be cleaned, so a
    // deleted source module cannot leave stale output behind.
    const cleanScript = await readFile(resolve(root, 'scripts/clean-build-outputs.mjs'), 'utf8')
    const cleanTargets = [...cleanScript.matchAll(/['"](packages\/[^'"]+\/lib)['"]/g)].map(match => match[1])
    const shippedLibDirs = (JSON.parse(manifestText) as { files: string[] }).files
      .filter(pattern => pattern.startsWith('packages/') && pattern.endsWith('/lib/**/*'))
      .map(pattern => pattern.slice(0, -'/**/*'.length))
    expect(cleanTargets).toEqual(shippedLibDirs)
    const buildCommand = (JSON.parse(manifestText) as { scripts: { build: string } }).scripts.build
    expect(buildCommand.indexOf('npm run clean:build-outputs')).toBeGreaterThanOrEqual(0)
    expect(buildCommand.indexOf('npm run generate:typert')).toBeGreaterThan(buildCommand.indexOf('npm run clean:build-outputs'))
    for (const capability of [
      '@deepseek-ai/dsh-tool-bash', '@deepseek-ai/dsh-tool-pwsh', '@deepseek-ai/dsh-tool-fs',
      '@deepseek-ai/dsh-tool-fs-search', '@deepseek-ai/dsh-tool-jobs', '@deepseek-ai/dsh-tool-skill',
      '@deepseek-ai/dsh-skill', '@contexera/dsh-agent-team/member-skills', '@deepseek-ai/dsh-tool-web',
    ]) expect(preset).toContain(`name: '${capability}'`)
    // The file-editing surface is stated, not inherited: `apply_patch` is off in the
    // Host default today, and a preset that left it unstated would silently widen
    // every Member's tools the day that default flips.
    expect(preset).toMatch(/- id: tool-fs\n\s+name: '@deepseek-ai\/dsh-tool-fs'\n\s+config:\n\s+applyPatch: false\n/)
    // The registry, per-Agent router and loader share one isolated realm; no
    // shared filesystem or Host-global provider can leak into Team skills.
    expect(preset).toContain('skills: true')
    expect(preset).not.toContain('@deepseek-ai/dsh-skill-filesystem')
    // Members plan through the ledger, so the session-local todo tool is
    // deliberately absent. The web bundle disables that row on the host plane,
    // which makes this preset's list the whole surface: removing the row really
    // removes the tool, and re-adding it should be a reviewed decision.
    expect(preset).not.toContain('@deepseek-ai/dsh-tool-todo')
    const bundleManifest = JSON.parse(manifestText) as {
      engines: { dsh?: string }
      peerDependencies: Record<string, string>
      exports: Record<string, { default?: string }>
      dsh: { client: { platform: string; inject: string[] } }
    }
    // A plugin's own `engines.dsh` decides DSH compatibility alone (peers are
    // then ignored), so it states the same certified line the peers do: one
    // line, one answer whichever field an installer reads.
    expect(bundleManifest.engines.dsh).toBe('>=0.4.0-rc.1 <0.4.1')
    expect(bundleManifest.peerDependencies['@deepseek-ai/dsh-tool-web']).toBe('>=0.4.0-rc.1 <0.4.1')
    expect(bundleManifest.peerDependencies['@deepseek-ai/dsh-command-compact']).toBe('>=0.4.0-rc.1 <0.4.1')
    expect(bundleManifest.peerDependencies['@deepseek-ai/dsh-agent-preset']).toBe('>=0.4.0-rc.1 <0.4.1')
    expect(bundleManifest.peerDependencies['@deepseek-ai/dsh-agent-preset-registry']).toBe('>=0.4.0-rc.1 <0.4.1')
    expect(bundleManifest.peerDependencies['@deepseek-ai/dsh-agent-presets']).toBeUndefined()
    expect(bundleManifest.peerDependencies['@deepseek-ai/dsh-client-ui-input-trigger']).toBeUndefined()
    // The certified baseline moves as one cut: every DSH peer carries the same
    // range, or an install resolves two DSH generations at once. No host-scope
    // package may sit in `dependencies` (see the host-scope gate below).
    expect([...dshPeerRanges(bundleManifest)]).toEqual(['>=0.4.0-rc.1 <0.4.1'])
    expect(preset).toContain('compaction: true')
    expect(preset).toContain('toolResultPruner: true')
    expect(preset).toContain('team_inbox, team_thread, team_attention, team_message, team_dm, team_task, team_view, team_subscription, and team_reminder')
    expect(preset).toContain('from a fully drained team_thread read, your own committed mutation, or a complete Thread rejection that provides one')
    expect(preset).toContain('A rejection is not a commit')
    expect(preset).toContain('only read does that')
    expect(preset).not.toContain('a rejection supplies no write basis')
    expect(preset).toContain('reply in plain text')
    expect(preset).toContain('not a reply channel for it')
    expect(preset).toContain('Lead with the conclusion or state; put mechanical detail')
    expect(preset).toContain('never drop detail a peer Member needs, move it below')
    expect(preset).toContain('mention the Human as @human — that is how they are notified')
    expect(preset).toContain('what needs deciding and what happens by default')
    // Autonomy is the default and the escalation bar is a closed list. The
    // 2026-10-05 ledger scan is why these lines exist: 836 of 1,502 Member
    // messages mentioned the Human, 51% drew an immediate reply, and the
    // median reply was 29 characters ("可以", "合吧", "分支删了吧") — the
    // Human was rubber-stamping work the Member already had grounds to
    // settle, and in 17% of replies was merely routing to another Member.
    // Each assertion below pins one of the three behaviours that scan found
    // missing; deleting one silently restores the escalation habit.
    expect(preset).toContain('Decide and act by default')
    expect(preset).toContain('Never close a message with a question whose answer you could determine yourself')
    expect(preset).toContain('Mention the Human only when one of these holds')
    expect(preset).toContain('A finished piece of work is reported, not submitted for approval')
    expect(preset).toContain('The Human is not a router')
    // Progress chatter is opt-in: an expected step earns no message, and a
    // taken Task is announced without waiting for anyone to bless the plan.
    expect(preset).toContain('Do not wait for anyone to confirm the plan')
    expect(preset).toContain('silence while working is normal and correct')
    // Disagreement resolves inside the team by function ownership (operator
    // approved this default on 2026-10-05), and an unverified claim is the
    // Member's gap to close rather than a decision handed upward.
    expect(preset).toContain('the Member whose function owns the area decides and the work continues')
    expect(preset).toContain('A gap in your own verification is yours to close')
    // One mention rule, and it is body-authored: the `@` is what makes a
    // mention, it delivers the one Message and never the Thread, and `@all`
    // carries no special meaning any more.
    expect(preset).toContain('Mention a Member by writing `@Handle` in the Message body')
    expect(preset).toContain('A mention delivers that one Message to that Member and never the Thread')
    expect(preset).not.toContain('@all')
    expect(preset).not.toContain('undeliveredMentions')
    expect(preset).not.toContain('pass structured Member refs in the mentions parameter')
    expect(preset).toContain('use the injected absolute paths')
    expect(preset).toContain('formal deliverables')
    expect(preset).toContain('your own judgment per task')
    expect(preset).not.toContain('SKILL.md')
    expect(preset).not.toContain('YAML front matter')
    // Memory upkeep follows the same split: the persona carries only the
    // resident rule (bounded index, detail in the note it names) and routes
    // the craft to the bundled member-memory-manager core skill.
    // One resident map says where each kind of knowledge lives, so a Member
    // never copies ownership, ledger facts or shared rules into its memory.
    expect(preset).toContain('# Where knowledge lives')
    expect(preset).toContain('Each kind of knowledge has one home: read it there, write it only there, and keep no second copy.')
    expect(preset).toContain('the ledger decides current state, and your memory is a clue to check, never evidence')
    expect(preset).toContain('Keep `memory.md` a bounded index, not a store')
    expect(preset).toContain('past 16 KiB only its leading lines are injected')
    expect(preset).toContain('the bundled `member-memory-manager` skill')
    // The plugin's unconfigured default is the whole Team surface: every tool it
    // defines. Neither shipped preset relies on that default — each declares its
    // own exact subset through the plugin's `only` config, which is the only
    // narrowing that reaches the model, because the visible list is read from
    // the registering scope's schemas.
    expect([...teamTools().keys()].sort()).toEqual([
      'team_inbox', 'team_attention', 'team_thread', 'team_dm', 'team_message', 'team_task', 'team_view', 'team_subscription', 'team_reminder', 'team_worker', 'team_switch_workspace',
      'team_overview', 'team_models',
      'member_create', 'project_create', 'project_owner', 'project_update',
      'member_update', 'member_state', 'member_workspace',
    ].sort())
    // The Member row names exactly the Host's own Member tool list, so the
    // shipped preset cannot drift from the surface Member activation validates:
    // adding a tool to the default set leaves the Member preset short until this
    // assertion is updated deliberately, and removing one cannot go unnoticed.
    expect(teamToolsOnlyList(preset).sort()).toEqual([...AGENT_TEAM_TOOL_NAMES].sort())

    const manifest = JSON.parse(manifestText) as {
      name: string
      files: string[]
      dependencies: Record<string, string>
      dsh: { bundle: { patch: string } }
    }
    expect(manifest.dsh.bundle.patch).toBe('./cordis.patch.yml')
    expect(manifest.files).not.toContain('packages/agent-team/preset/**/*')
    expect(manifest.files).toContain('packages/agent-team/core-skills/**/*')
    expect(manifest.files).toContain('packages/agent-team/lib/**/*')
    expect(manifest.files).toContain('packages/client-agent-team/lib/**/*')
    expect(manifest.name).toBe('@contexera/dsh-agent-team')
    // Only this bundle's own two regular dependencies remain: the external
    // context engine and its judge are gone, so nothing here resolves a
    // package the profile would have to install for us.
    // OAR joined them with the Worker provider: the Profile must install it
    // because the Host resolves it at run time, not as a peer the Host already has.
    expect(manifest.dependencies).toEqual({
      '@botiverse/oar': '0.95.1',
      yaml: '^2.9.1',
      zod: '4.6.6',
    })
    expect(bundleManifest.dsh.client).toEqual({
      platform: 'web',
      // The Client half classifies a stream end with the Gateway's carrier-error
      // class, so the module table has to answer for that request: the bundle
      // purity gate rejects the value import without this row.
      external: ['@deepseek-ai/dsh-api-gateway/client'],
      inject: expect.not.arrayContaining(['@contexera/dsh-agent-team/host']),
    })
    // An ordering hint for a package DSH no longer publishes is dead weight in
    // the manifest and a hard install failure as a peer.
    expect(bundleManifest.dsh.client.inject).not.toContain('@deepseek-ai/dsh-client-runtime')
    expect(bundleManifest.peerDependencies['@deepseek-ai/dsh-client-runtime']).toBeUndefined()
    expect(bundleManifest.dsh.client.inject).not.toContain('@deepseek-ai/dsh-client-ui-input-trigger')
    expect(bundleManifest.exports['./client']?.default).toBe('./packages/client-agent-team/lib/client.js')

    // Every declared subpath is also mirrored in the resolution facades, which
    // scripts/sync-paths.mjs builds from its own hardcoded maps — the script
    // never reads package.json, so a subpath added to `exports` alone resolves
    // at runtime (the Loader reads the real map) while any source import of it
    // fails to compile, and `--check` stays green because the script is its own
    // source of truth. `.` is the bare package name and `./package.json` is not
    // a module; neither earns a facade row.
    const syncPaths = await readFile(resolve(root, 'scripts/sync-paths.mjs'), 'utf8')
    const facaded = new Set([...syncPaths.matchAll(/'@contexera\/dsh-agent-team\/([a-z-]+)'/g)].map(match => match[1]!))
    for (const subpath of Object.keys(bundleManifest.exports)) {
      if (subpath === '.' || subpath === './package.json') continue
      expect(
        facaded.has(subpath.replace(/^\.\//, '')),
        `subpath '${subpath}' is declared in package.json exports but missing from scripts/sync-paths.mjs`,
      ).toBe(true)
    }

    // Row health: every package row the declarative definition names must
    // resolve from this repository's linked node_modules — the same walk a
    // real profile install performs above its composition base. The
    // composition-level mount of this exact definition is exercised by the
    // browser lane against the assembled bundle.
    const resolution = createRequire(pathToFileURL(join(root, 'package.json')).href)
    const rows = [...preset.matchAll(/name:\s*'([^']+)'/g)].map(match => match[1]!)
    expect(rows.length).toBeGreaterThanOrEqual(15)
    for (const row of rows) {
      if (row === 'cordis:group') continue
      expect(() => resolution.resolve(row), `preset row '${row}' does not resolve`).not.toThrow()
    }
    // Resolution against this repository's node_modules is necessary, never
    // sufficient: the Loader resolves a row from the *profile*, which links this
    // bundle and the host closure and nothing nested inside this bundle's
    // dependency tree. A dependency's subpath therefore resolves here and fails
    // in a real profile — the row reports `never started` and every Member is
    // left unavailable, which is what the browser lane caught. Only a host
    // package or this bundle's own name is reachable from a row.
    for (const row of rows) {
      expect(
        row.startsWith('@deepseek-ai/') || row === '@contexera/dsh-agent-team' || row.startsWith('@contexera/dsh-agent-team/'),
        `preset row '${row}' is neither a host-closure package nor this bundle's own subpath, so a real profile cannot resolve it`,
      ).toBe(true)
    }
  })

  it('ships a separate isolated team-manager preset with the ordinary coding surface', async () => {
    const patch = await readFile(resolve(root, 'cordis.patch.yml'), 'utf8')
    const preset = teamManagerPresetText(patch)
    // The manager preset is an explicit sibling; the isolated registry default
    // still names team-member, so an unnamed Session can never become manager.
    expect(preset).toContain("name: '@deepseek-ai/dsh-agent-preset'")
    expect(preset).toContain('id: team-manager')
    expect(patch).toContain('default: team-member')
    for (const row of [
      '@deepseek-ai/dsh-persona',
      '@deepseek-ai/dsh-agent-instructions',
      '@deepseek-ai/dsh-time-context',
      '@deepseek-ai/dsh-tool-bash',
      '@deepseek-ai/dsh-tool-pwsh',
      '@deepseek-ai/dsh-tool-fs',
      '@deepseek-ai/dsh-tool-fs-search',
      '@deepseek-ai/dsh-tool-jobs',
      '@deepseek-ai/dsh-tool-skill', '@deepseek-ai/dsh-skill', '@contexera/dsh-agent-team/member-skills',
      '@deepseek-ai/dsh-tool-web',
      '@deepseek-ai/dsh-tool-ask-user',
      '@deepseek-ai/dsh-compaction-basic',
      '@deepseek-ai/dsh-command-compact',
      '@deepseek-ai/dsh-compaction-tool-result-pruner',
      // The manager's own private memory index: the Member context plugin is
      // excluded above, so this row is the only memory entry point it has.
      '@contexera/dsh-agent-team/manager-context',
      // The rules of every Workspace, which the manager curates: the same row
      // the Member preset mounts, resolved for the manager by the Host.
      '@contexera/dsh-agent-team/workspace-rules-context',
    ]) expect(preset).toContain(`name: '${row}'`)
    expect(preset).toMatch(/- id: tool-fs\n\s+name: '@deepseek-ai\/dsh-tool-fs'\n\s+config:\n\s+applyPatch: false\n/)
    expect(preset).toContain("name: '@deepseek-ai/dsh-tool-registry-native'")
    expect(preset).toContain('skills: true')
    // No Member identity, Member context/time, Member memory or compaction
    // engine, todo tool, rollover/Worker policy, grants, or Project-owner
    // authority enters this composition; the manager's memory arrives through
    // its own row above. The Team tool family enters only as the subset the
    // manager needs: two read tools plus seven write tools, and nothing else.
    expect(preset).toContain("name: '@contexera/dsh-agent-team/tools'")
    expect(preset).toMatch(/- id: team-tools\n\s+name: '@contexera\/dsh-agent-team\/tools'\n\s+config:\n\s+only:\n\s+- team_overview\n\s+- team_models\n\s+- member_create\n\s+- project_create\n\s+- project_owner\n/)
    // The two shipped presets partition the plugin's default surface exactly:
    // the Member row asserted above plus this one is every tool it defines, so a
    // new tool can reach no Session until a preset names it, and neither preset
    // can silently drop one it used to declare.
    expect([...teamToolsOnlyList(preset), ...AGENT_TEAM_TOOL_NAMES].sort())
      .toEqual([...teamTools().keys()].sort())
    for (const absent of [
      ...AGENT_TEAM_TOOL_NAMES,
      '@contexera/dsh-agent-team/member-context',
      '@contexera/dsh-agent-team/member-time-context',
      '@contexera/dsh-agent-team/member-compaction-engine',
      '@deepseek-ai/dsh-tool-todo',
      '@deepseek-ai/dsh-skill-filesystem',
    ]) expect(preset).not.toContain(absent)
    expect(preset).not.toContain('extraToolGrants')
    expect(preset).not.toContain('projectOwner')
    // The manager agent has the ordinary shared directory tool only through
    // the inherited global surface, not a preset declaration.
    expect(preset).not.toContain('working_directory')
    const persona = personaInstructionText(preset)
    expect(persona).toContain('You are the Team manager')
    expect(persona).toContain("Edit a Member's memory, notes, or skills only within the Human's current request")
    expect(persona).not.toMatch(/never edit a Member's memory/i)
    // The resident prompt carries the routing the on-demand skills expand:
    // current Team evidence, event loops, and the memory review points.
    expect(persona).toContain('team_overview')
    expect(persona).toContain('event loops')
    expect(persona).toContain('Review your memory at meaningful checkpoints')
    expect(persona).toContain('nine manager tools')
    expect(persona.length).toBeLessThanOrEqual(MANAGER_PERSONA_CHARACTER_BUDGET)
  })

  it('reads the tool-fs applyPatch declaration through a CRLF checkout', async () => {
    // Windows checks out cordis.patch.yml with CRLF endings. The row that turns
    // applyPatch off is a logical YAML line, so the byte that ends it must never
    // hide it from the shipping assertion above, which matches '\n' exactly.
    const patch = await readFile(resolve(root, 'cordis.patch.yml'), 'utf8')
    const crlf = patch.replaceAll('\r\n', '\n').replaceAll('\n', '\r\n')
    const preset = teamMemberPresetText(crlf)
    expect(preset).not.toContain('\r')
    expect(preset).toMatch(/- id: tool-fs\n\s+name: '@deepseek-ai\/dsh-tool-fs'\n\s+config:\n\s+applyPatch: false\n/)
  })
})

// Boot-critical host-closure surface (GitHub issue #28): DSH Desktop
// generation installers strip `@deepseek-ai/*` copies from the plugin
// generation and resolve them from the host closure. A `dependencies` entry
// would be deleted with the generation, so no host-scope package may sit
// there; every other reachable root must already be host-side. This test pins
// that surface: adding a root is a deliberate act in the same change that
// needs it. Resolvability itself is proven empirically by the stripped-closure
// boot check, not here.
describe('Boot-critical host closure surface', () => {
  // The vendored sqlite backend's only runtime roots beyond our peers (see
  // packages/agent-team/src/vendor/storage-sqlite/): the kv facet types live
  // in dsh-storage, the Config validator in schemastery.
  const SQLITE_VENDOR_EXTRA_RUNTIME_ROOTS = ['@deepseek-ai/dsh-storage', '@deepseek-ai/schemastery']
  // Pre-existing preset building blocks the host provides outside our peers
  // (persona text, instruction budget, compaction rows). Pinned, not open:
  // a new preset row outside peers fails below just like a new import does.
  const PRESET_HOST_ROWS = [
    '@deepseek-ai/dsh-persona',
    '@deepseek-ai/dsh-agent-instructions',
    '@deepseek-ai/dsh-compaction-tool-result-pruner',
    '@deepseek-ai/dsh-time-context',
    '@deepseek-ai/dsh-tool-ask-user',
  ]

  // Value imports survive the build into the shipped bundle; `import type`
  // erases and can never break the loader, so only value imports count.
  function valueImportSpecifiers(source: string): string[] {
    const found: string[] = []
    for (const pattern of [
      /import\s+(?!type\b)(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/g,
      /export\s+(?!type\b)(?:[^'"]*?\sfrom\s+)['"]([^'"]+)['"]/g,
      /[^.\w$]import\(\s*['"]([^'"]+)['"]\s*\)/g,
    ]) {
      for (const match of source.matchAll(pattern)) {
        if (match[1] !== undefined) found.push(match[1])
      }
    }
    return found
  }

  function packageRoot(specifier: string): string | undefined {
    if (specifier === '' || specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:')) return undefined
    const segments = specifier.split('/')
    return specifier.startsWith('@') ? segments.slice(0, 2).join('/') : segments[0]
  }

  it('keeps every reachable runtime root and loader row inside the host closure', async () => {
    const [manifestText, patch] = await Promise.all([
      readFile(resolve(root, 'package.json'), 'utf8'),
      readFile(resolve(root, 'cordis.patch.yml'), 'utf8'),
    ])
    const preset = teamMemberPresetText(patch)
    const manifest = JSON.parse(manifestText) as {
      dependencies: Record<string, string>
      peerDependencies: Record<string, string>
      scripts: Record<string, string>
    }
    expect(
      Object.keys(manifest.dependencies).filter(name => name.startsWith('@deepseek-ai/')),
      'host-scope packages in dependencies are deleted from the Desktop generation with no host fallback',
    ).toEqual([])

    const reachable = new Map<string, string>()
    const note = (name: string, via: string) => {
      if (!reachable.has(name)) reachable.set(name, via)
    }
    // The Client ships under a separate bundled contract; only the Host-side
    // sources whose imports enter the generation matter here.
    for (const dir of ['packages/agent-team/src', 'packages/tool-agent-team/src']) {
      const absolute = resolve(root, dir)
      for (const entry of await readdir(absolute, { recursive: true })) {
        if (!entry.endsWith('.ts')) continue
        const file = join(absolute, entry)
        for (const specifier of valueImportSpecifiers(await readFile(file, 'utf8'))) {
          // The build replaces this one module after tsc. native-mcp-loader.spec
          // checks the resulting imports and runs it in a stripped Node host.
          if (file === resolve(root, 'packages/agent-team/src/native-mcp-loader.ts')
            && ['@deepseek-ai/dsh-mcp-client/src/tool-loading.ts', '@deepseek-ai/dsh-mcp-client/src/tools.ts'].includes(specifier)) {
            expect(manifest.scripts.build).toContain('tsc -p packages/agent-team/tsconfig.build.json && npm run build:native-mcp-loader')
            expect(manifest.scripts['build:native-mcp-loader']).toBe('node scripts/build-native-mcp-loader.mjs')
            continue
          }
          // Self-references resolve inside our own installed copy, which the
          // Desktop strip does not touch. Pinned to our own package name so a
          // typo'd sibling scope still fails below.
          if (specifier === '@contexera/dsh-agent-team' || specifier.startsWith('@contexera/dsh-agent-team/')) continue
          const name = packageRoot(specifier)
          if (name !== undefined) note(name, file)
        }
      }
    }
    // Loader rows resolve package names from the same closure, so patch and
    // preset `name:` rows are reachable roots too. Own-scope rows ship inside
    // this tarball; Desktop only strips `@deepseek-ai/*`.
    for (const [text, via] of [[patch, 'cordis.patch.yml'], [preset, 'team-member preset definition']] as const) {
      for (const match of text.matchAll(/name:\s*['"]([^'"]+)['"]/g)) {
        const row = match[1]
        if (row === undefined || row.startsWith('@contexera/')) continue
        const name = packageRoot(row)
        if (name !== undefined && name.startsWith('@deepseek-ai/')) note(name, via)
      }
    }

    const allowed = new Set([
      ...Object.keys(manifest.peerDependencies),
      ...Object.keys(manifest.dependencies),
      ...SQLITE_VENDOR_EXTRA_RUNTIME_ROOTS,
      ...PRESET_HOST_ROWS,
    ])
    const outside = [...reachable.entries()]
      .filter(([name]) => !allowed.has(name))
      .map(([name, via]) => `${name} (via ${via})`)
      .sort()
    expect(outside, 'reachable roots outside peers and the pinned extras would not resolve from a stripped Desktop generation').toEqual([])
    // Non-vacuous: the vendored extras must actually be reached, or the
    // allowlist is dead weight hiding a removed fork.
    for (const extra of SQLITE_VENDOR_EXTRA_RUNTIME_ROOTS) {
      expect([...reachable.keys()], `the vendored sqlite backend no longer reaches ${extra}`).toContain(extra)
    }
  })

  it('keeps the removed sqlite package out of every shipped source import', async () => {
    // The gate above sees value imports; a type-only import would erase at
    // build and stay harmless, but it would still tie shipped sources to the
    // package this vendoring exists to escape — forbid every import kind.
    // (The compat spec imports it deliberately and lives outside src.)
    const offenders: string[] = []
    for (const dir of ['packages/agent-team/src', 'packages/tool-agent-team/src']) {
      const absolute = resolve(root, dir)
      for (const entry of await readdir(absolute, { recursive: true })) {
        if (!entry.endsWith('.ts')) continue
        const file = join(absolute, entry)
        if (/(?:import|export)[^'"]*from\s*['"]@deepseek-ai\/dsh-storage-sqlite['"]/.test(await readFile(file, 'utf8'))) {
          offenders.push(file)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})

// The persona above the tool rows is the one instruction surface every Member
// pays for on every turn, in every Workspace, on every install. These two tests
// are the mechanical half of "workflow discipline": they cannot judge wording,
// but they stop the text from growing silently and from losing a rule whole.
describe('Agent Team Member persona', () => {
  it('stays inside the reviewed prompt budget', async () => {
    const preset = await readFile(resolve(root, 'cordis.patch.yml'), 'utf8').then(teamMemberPresetText)
    const persona = personaInstructionText(preset)
    // Extraction guard: a renamed config key would empty the text and make the
    // budget assertion meaningless, so prove the persona was actually found.
    expect(persona).toContain('You are an Agent Team Member')
    expect(
      persona.length,
      `The Member persona is ${persona.length} characters; the reviewed budget is ${PERSONA_CHARACTER_BUDGET}. `
      + 'Trim it back to the budget, or raise PERSONA_CHARACTER_BUDGET in this file deliberately — every Member '
      + 'pays this text on every turn.',
    ).toBeLessThanOrEqual(PERSONA_CHARACTER_BUDGET)
  })

  // Token-level anchors, not sentences: rewording is Cole's issue 07 territory and
  // must stay free, while losing a whole rule has to fail. These are the rules the
  // persona is the only carrier of, chosen to not overlap the sentence assertions
  // in the shipping contract above (reply channels, the token story, the two
  // message tiers, the private space).
  it('keeps the rules only the persona carries', async () => {
    const preset = await readFile(resolve(root, 'cordis.patch.yml'), 'utf8').then(teamMemberPresetText)
    const persona = personaInstructionText(preset)
    for (const rule of [
      // The Team tool family, named in prose so a Member knows the surface exists.
      'team_view', 'team_inbox', 'team_thread', 'team_message', 'team_task',
      // Attention is the one control a Member holds over its own wake cost.
      'team_attention',
      // Branded refs are written with exactly one colon.
      'never a double colon',
      // Work on a Task is announced with a Claimed direction before it starts.
      'Claim a Direction',
      // A decision owed states what needs deciding and the default outcome.
      'what needs deciding and what happens by default',
      // Owners proactively watch their own areas through both trigger kinds.
      'proactively creates reminders/subscriptions',
    ]) {
      expect(persona, `the Member persona no longer carries the "${rule}" rule`).toContain(rule)
    }
  })

  // The persona is a prompt TEMPLATE: `{{name}}` groups resolve strictly against
  // the variables the running loop registers, and an unregistered name throws at
  // render time — after the turn has started, so the failure surfaces as a Member
  // that accepts work and then writes nothing. Reading the YAML text cannot see
  // that: the text is valid and the extraction above is happy. Only rendering it
  // through the real registry does. This gate mounts the real persona row with the
  // shipped prefix and renders it, registering exactly the variables that every
  // dsh line inside the declared peer range provides, so text that needs a
  // narrower line's variable fails here instead of in a Member Session.
  it('renders through the prompt registry with nothing but the portable variables', async () => {
    const preset = await readFile(resolve(root, 'cordis.patch.yml'), 'utf8').then(teamMemberPresetText)
    const persona = personaInstructionText(preset)
    expect(persona).toContain('You are an Agent Team Member')
    const ctx = new Context()
    try {
      await ctx.plugin(MemorySessionDataService)
      await ctx.plugin(Projections)
      await ctx.plugin(SystemPrompt)
      // provider/model are the intersection across the peer range; `cwd` is not.
      // The values are irrelevant to the claim — only the registered NAMES are,
      // because a name is what makes a `{{reference}}` resolvable.
      ctx.systemPrompt.variable('provider', () => 'test-provider')
      ctx.systemPrompt.variable('model', () => 'test-model')
      const key = { agent: 'shipping-contract-persona' }
      const scope = createScope(ctx, key)
      await scope.ctx.plugin(Persona, { prefix: persona })
      const rendered = renderPrompt(await ctx.systemPrompt.assemble({ scope: key }))
      expect(rendered).toContain('You are an Agent Team Member')
    } finally {
      await ctx.fiber.dispose()
    }
  })
})
