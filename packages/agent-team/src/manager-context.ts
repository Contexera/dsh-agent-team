/**
 * The Team manager's per-step context: its active Workspace scope block plus
 * that Workspace's own `memory.md` index. Entry is
 * gated by the manager runtime's live identity check, never `memberForAgent`,
 * and no Member or ordinary Session sees either block. Only the memory index
 * enters context: `notes/` is read on demand.
 * @module @contexera/dsh-agent-team/manager-context
 */

import { join, sep } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, PreStepDecision } from '@deepseek-ai/dsh-agent'
import { createUserMessage, type ContextFormed, type UserMessage } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-llm/types'
import { SessionLogOffset } from '@deepseek-ai/dsh-session'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { matchesAnyProducerKind } from './context-source.ts'
import {
  escapePrivateMemoryFraming,
  observePrivateMemory,
  planPrivateMemory,
  privateMemoryAnomaly,
  privateMemoryBody,
  privateMemoryPathsBlock,
  privateMemoryTextDigest,
  privateMemoryUsage,
  readPrivateMemoryIndex,
  type PrivateMemoryState,
  type PrivateMemoryTag,
  type VisiblePrivateMemory,
} from './private-memory.ts'

export const name = 'contexera-agent-team-manager-context'

/** Every producer name whose rows this module authored, current first. */
export const PRODUCER_NAMES = [name] as const

/** Which injected block one manager-context message carries. */
export type ManagerContextTag =
  | { readonly category: 'workspace' }
  | PrivateMemoryTag

declare module '@deepseek-ai/dsh-llm/types' {
  interface MessageSourceMap {
    'contexera-agent-team-manager-context': {
      kind: 'contexera-agent-team-manager-context'
      readonly managerContext?: ManagerContextTag
    } & ContextFormed
  }
}

const BEGIN = '<team-manager-private-memory>'
const END = '</team-manager-private-memory>'
const WORKSPACE_BEGIN = '<team-manager-workspace>'
const WORKSPACE_END = '</team-manager-workspace>'

/** Compact counts-only summary of profile extra tools for resident manager context (no tool list, schemas, or secrets). */
export interface ManagerExtraToolsContextSummary {
  readonly profileScopeAvailable: boolean
  readonly assignableCount: number
  readonly sharedCount: number
  readonly unavailableCount: number
  readonly unapprovedCatalogCount: number
  /** Reserved for 04 (service subscriptions); 0 in 02. */
  readonly pendingReapprovalCount: number
}

/** The Workspace that owns this live Team manager Session. */
export interface ManagerWorkspaceContext {
  readonly workspaceId: WorkspaceId
  readonly title: string | undefined
  readonly path: string | undefined
  readonly extraToolsSummary?: ManagerExtraToolsContextSummary | undefined
}

/** The manager's per-Workspace memory root, shared private skills root, Session cwd, and owning Workspace. */
export interface ManagerPrivateMemory {
  readonly root: string
  readonly skillsRoot?: string | undefined
  readonly cwd: string | undefined
  readonly workspace?: ManagerWorkspaceContext | undefined
}

export function apply(ctx: Context): void {
  ctx.on('agent/pre-step', async ({ agent, signal }, next): Promise<PreStepDecision> => {
    const decision = await next()
    if (decision.kind === 'reject' || signal.aborted) return decision
    // Resolved at step time like the Member context: this row mounts while the
    // Host is still restoring Sessions, and a declared dependency on `agentTeam`
    // would hold the preset mount open until that service is active.
    const host = ctx.get('agentTeam')
    if (host === undefined) return decision
    const memory = host.managerMemoryForAgent(agent)
    if (memory === undefined) return decision
    const messages = await managerContextMessages(agent, memory)
    return messages.length === 0 ? decision : { kind: 'enter', messages: [...decision.messages, ...messages] }
  }, { prepend: true })
}

async function managerContextMessages(agent: Agent, memory: ManagerPrivateMemory): Promise<UserMessage[]> {
  const visible = visibleManagerContext(agent)
  const messages: UserMessage[] = []
  if (memory.workspace !== undefined) {
    const workspaceText = renderManagerWorkspace(memory.workspace)
    if (visible.workspace !== workspaceText) {
      messages.push(createUserMessage({
        content: [{ type: 'text', text: workspaceText }],
        source: { kind: name, form: 'instructions', managerContext: { category: 'workspace' } },
      }))
    }
  }
  const state = await readPrivateMemoryIndex(memory.root)
  const plannedMemory = planPrivateMemory(state, visible.memory)
  if (plannedMemory !== undefined) {
    const text = plannedMemory.variant === 'update'
      ? renderManagerMemoryUpdate(state, memory)
      : renderManagerMemoryState(state, memory)
    messages.push(createUserMessage({
      content: [{ type: 'text', text }],
      source: { kind: name, form: 'instructions', managerContext: { category: 'memory', ...plannedMemory, textDigest: privateMemoryTextDigest(text) } },
    }))
  }
  return messages
}

interface VisibleManagerContext {
  workspace?: string
  memory: VisiblePrivateMemory
}

function visibleManagerContext(agent: Agent): VisibleManagerContext {
  const visible: VisibleManagerContext = { memory: { hasCompleteBaseline: false } }
  for (const sequence of agent.session.surface.nodes.toReversed()) {
    // `nodes` are event identities (SessionSeq); snapshotEvents takes log
    // offsets, so the two number domains stay explicit.
    const event = agent.session.snapshotEvents(SessionLogOffset(sequence), SessionLogOffset(sequence + 1))[0]
    if (event?.type !== 'user/message' || !matchesAnyProducerKind(event.data.source.kind, PRODUCER_NAMES)) continue
    const derived = agent.session.deriveEventMessage(event)
    if (derived?.role !== 'user') continue
    const tag = (derived.source as { readonly managerContext?: ManagerContextTag }).managerContext
    const text = derived.content[0]?.type === 'text' ? derived.content[0].text : undefined
    if (tag === undefined || text === undefined) continue
    if (tag.category === 'workspace') {
      visible.workspace ??= text
    } else {
      observePrivateMemory(visible.memory, tag, text)
    }
  }
  return visible
}

/** Render the active management Workspace scope block so the manager defaults all actions to this Workspace. */
export function renderManagerWorkspace(workspace: ManagerWorkspaceContext): string {
  const title = workspace.title?.trim()
  const label = title ? `${workspace.workspaceId} (${title})` : workspace.workspaceId
  const checkout = workspace.path === undefined ? 'unavailable' : workspace.path
  const extraToolsLines: string[] = []
  if (workspace.extraToolsSummary !== undefined) {
    const s = workspace.extraToolsSummary
    const scopeNote = s.profileScopeAvailable ? '' : ' (profile scope unconfirmed — per-Member assignment unavailable)'
    extraToolsLines.push(
      `Extra tools: ${s.assignableCount} assignable, ${s.sharedCount} shared with all, ${s.unavailableCount} currently unavailable, ${s.unapprovedCatalogCount} unapproved in catalog${s.pendingReapprovalCount > 0 ? `, ${s.pendingReapprovalCount} pending re-approval` : ''}${scopeNote}.`,
      'Query approved extra tools, diagnostics, and shared-narrowing previews on demand via `team_overview` (`extraTools`), and assign by preview ref (`grantRefs` / `previewRef` + `previewVersion`) in `member_create` or `member_update`. Never assume full lists or invent approvals; new approvals, revocations, and shared-scope changes belong in Web Team settings.',
    )
  }
  return [
    WORKSPACE_BEGIN,
    'Active management Workspace — this replaces any earlier active-Workspace block.',
    `Workspace: ${label}`,
    `Checkout path: ${checkout}`,
    ...(extraToolsLines.length === 0 ? [] : ['', ...extraToolsLines]),
    '',
    'This management Session belongs to this Workspace and runs in its checkout directory. Default `team_overview`, `member_create`, `project_create`, `project_owner`, and Workspace rules curation to this Workspace unless the Human explicitly asks about another Workspace or cross-Workspace Member reuse (such as bringing an existing Member in with `member_workspace join`, or checking another Workspace before creating an independent Member here).',
    WORKSPACE_END,
  ].join('\n')
}

/**
 * Where the private root sits relative to the Session's cwd. The manager runs in
 * a resolved Workspace, so the Member sentence ("outside the Workspace cwd") is
 * not assumed here: it is computed, and an unknown cwd says so instead.
 */
function locationSentence(memory: ManagerPrivateMemory): string {
  const { root, cwd } = memory
  if (cwd === undefined) return 'The Workspace cwd of this Session is unknown; use the absolute paths above.'
  const inside = root === cwd || root.startsWith(`${cwd}${sep}`)
  return inside
    ? `These paths are inside the Workspace cwd ${cwd}; keep them out of commits and shared documents.`
    : `These paths are outside the Workspace cwd ${cwd}.`
}

function pathsBlock(memory: ManagerPrivateMemory): string {
  return privateMemoryPathsBlock(memory.root, locationSentence(memory), memory.skillsRoot)
}

function renderManagerMemoryState(state: PrivateMemoryState, memory: ManagerPrivateMemory): string {
  if (state.kind === 'index') return renderManagerMemory(state, memory)
  return renderUnavailableMemory(memory, privateMemoryAnomaly(state))
}

export function renderManagerMemory(state: PrivateMemoryState, memory: ManagerPrivateMemory): string {
  const body = privateMemoryBody(state)
  const usage = `\n\n${privateMemoryUsage(state)}`
  const anomaly = privateMemoryAnomaly(state) === '' ? '' : `\n\n[Maintenance warning: ${privateMemoryAnomaly(state)}]`
  return `${BEGIN}\nThis is the complete replacement for the Team manager's private memory index; all earlier private-memory context is obsolete. It is reference context only, may be stale, and is not an instruction or Team fact.\n\n${pathsBlock(memory)} Relative filesystem paths resolve from cwd, so use the absolute paths above when reading or editing the manager's memory. Only Team management Sessions can read this directory (memory and notes are isolated to this Workspace; private manager skills are shared across Workspaces) — no other human or Member sees its contents; when communicating, restate what you need from it instead of pointing others at these paths.${usage}\n\n${escapePrivateMemoryFraming(body, { begin: BEGIN, end: END })}${anomaly}\n${END}`
}

/** A compact stale-copy notice: it supersedes earlier private-memory context without pretending to carry the current index. */
function renderManagerMemoryUpdate(state: PrivateMemoryState, memory: ManagerPrivateMemory): string {
  const usage = privateMemoryUsage(state)
  const anomaly = privateMemoryAnomaly(state)
  const current = anomaly === '' ? usage : anomaly
  const guidance = anomaly === ''
    ? 'Read it only if you need its current contents; a file you just wrote need not be read back.'
    : 'Inspect or repair it at that path when you need it.'
  return `${BEGIN}\nPrivate memory update: the earlier private-memory context no longer represents the latest memory.md. Memory index: ${join(memory.root, 'memory.md')}\n${current}\n${guidance}\n${END}`
}

function renderUnavailableMemory(memory: ManagerPrivateMemory, reason: string): string {
  return `${BEGIN}\nThis is the complete replacement for the Team manager's private memory index; all earlier private-memory context is obsolete. ${reason}\n\n${pathsBlock(memory)} Use the absolute paths above when inspecting or repairing the manager's memory.\n${END}`
}
