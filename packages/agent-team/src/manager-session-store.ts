/**
 * Private pointers for each Workspace's current Team manager Session. This is
 * metadata outside the append-only Team ledger: it records which Session each
 * Workspace's manager entry currently resolves to, never a Team fact.
 *
 * Older builds stored one home-wide pointer under the `'current'` key; reads
 * transparently honor that legacy row for its recorded Workspace, and the
 * first write for that Workspace migrates it onto its per-Workspace key.
 * @module @contexera/dsh-agent-team/manager-session-store
 */

import { z } from 'zod'
import { defineDomain, domainTable, type KvTable } from '@deepseek-ai/dsh-storage-domain'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace'

const LEGACY_MANAGER_SESSION_POINTER_KEY = 'current' as const
const WORKSPACE_POINTER_PREFIX = 'workspace:' as const

export type ManagerSessionPointerKey = typeof LEGACY_MANAGER_SESSION_POINTER_KEY | `${typeof WORKSPACE_POINTER_PREFIX}${string}`

export function managerWorkspacePointerKey(workspaceId: WorkspaceId): `${typeof WORKSPACE_POINTER_PREFIX}${string}` {
  return `${WORKSPACE_POINTER_PREFIX}${workspaceId}`
}

/** Durable manager destination. `workspaceId` anchors which Workspace owns this manager Session. */
export interface ManagerSessionPointer {
  readonly sessionId: SessionId
  readonly workspaceId: WorkspaceId
  /** Earlier generations stay Team-owned history, never ordinary reusable blanks. */
  readonly previousSessionIds?: readonly SessionId[]
}

const pointerSchema = z.object({
  sessionId: z.string().min(1).transform(value => value as SessionId),
  workspaceId: z.string().min(1).transform(value => value as WorkspaceId),
  previousSessionIds: z.array(z.string().min(1).transform(value => value as SessionId)).readonly().optional(),
}).strict().transform((value): ManagerSessionPointer => Object.freeze({
  sessionId: value.sessionId,
  workspaceId: value.workspaceId,
  ...value.previousSessionIds === undefined ? {} : { previousSessionIds: value.previousSessionIds },
}))

/** The manager's private storage domain, separate from the Team operation ledger. */
export const managerSessionDomainSpec = defineDomain({
  name: 'agent_team_manager',
  version: 1,
  tables: {
    pointer: domainTable<ManagerSessionPointerKey, ManagerSessionPointer>(pointerSchema),
  },
})

/** Test-facing storage seam: production uses the DomainFacility table, tests can inject their own implementation. */
export interface ManagerSessionStoreLike {
  read(workspaceId: WorkspaceId): ManagerSessionPointer | undefined
  list(): readonly ManagerSessionPointer[]
  ownedSessionIds(): readonly SessionId[]
  /** Workspace recorded on an unmigrated legacy `'current'` row, if one still sits on disk. */
  legacyPointerWorkspaceId?(): WorkspaceId | undefined
  writeIfExpected(
    workspaceId: WorkspaceId,
    expectedSessionId: SessionId | undefined,
    pointer: ManagerSessionPointer,
  ): Promise<boolean>
}

/** Per-Workspace manager pointers over the private domain table, with lossless legacy `'current'` migration. */
export class ManagerSessionStore implements ManagerSessionStoreLike {
  constructor(
    private readonly table: KvTable<ManagerSessionPointerKey, ManagerSessionPointer>,
  ) {}

  legacyPointerWorkspaceId(): WorkspaceId | undefined {
    return this.table.get(LEGACY_MANAGER_SESSION_POINTER_KEY)?.workspaceId
  }

  read(workspaceId: WorkspaceId): ManagerSessionPointer | undefined {
    const scoped = this.table.get(managerWorkspacePointerKey(workspaceId))
    if (scoped !== undefined) return scoped
    const legacy = this.table.get(LEGACY_MANAGER_SESSION_POINTER_KEY)
    return legacy?.workspaceId === workspaceId ? legacy : undefined
  }

  list(): readonly ManagerSessionPointer[] {
    const byWorkspace = new Map<WorkspaceId, ManagerSessionPointer>()
    let legacy: ManagerSessionPointer | undefined
    for (const [key, pointer] of this.table.entries()) {
      if (key === LEGACY_MANAGER_SESSION_POINTER_KEY) {
        legacy = pointer
      } else if (key.startsWith(WORKSPACE_POINTER_PREFIX)) {
        byWorkspace.set(pointer.workspaceId, pointer)
      }
    }
    if (legacy !== undefined && !byWorkspace.has(legacy.workspaceId)) {
      byWorkspace.set(legacy.workspaceId, legacy)
    }
    return Object.freeze([...byWorkspace.values()].sort((left, right) =>
      left.workspaceId < right.workspaceId ? -1 : left.workspaceId > right.workspaceId ? 1 : 0))
  }

  ownedSessionIds(): readonly SessionId[] {
    const owned = new Set<SessionId>()
    for (const [, pointer] of this.table.entries()) {
      for (const previous of pointer.previousSessionIds ?? []) owned.add(previous)
      owned.add(pointer.sessionId)
    }
    return Object.freeze([...owned])
  }

  /**
   * Persist only while the caller's observed Session is still current for
   * `workspaceId`. The runtime's per-Workspace chain supplies all in-process
   * serialization; a second writer to this home would need that same lock.
   */
  async writeIfExpected(
    workspaceId: WorkspaceId,
    expectedSessionId: SessionId | undefined,
    pointer: ManagerSessionPointer,
  ): Promise<boolean> {
    if (pointer.workspaceId !== workspaceId) {
      throw new Error(`manager pointer workspace '${pointer.workspaceId}' does not match target '${workspaceId}'`)
    }
    const current = this.read(workspaceId)
    if (current?.sessionId !== expectedSessionId) return false
    await this.table.put(managerWorkspacePointerKey(workspaceId), Object.freeze({ ...pointer }))
    const legacy = this.table.get(LEGACY_MANAGER_SESSION_POINTER_KEY)
    if (legacy?.workspaceId === workspaceId) {
      try {
        await this.table.delete(LEGACY_MANAGER_SESSION_POINTER_KEY)
      } catch {
        // The per-Workspace key already takes precedence on read(), and
        // ownedSessionIds() deduplicates both rows until a later cleanup.
      }
    }
    return true
  }
}
