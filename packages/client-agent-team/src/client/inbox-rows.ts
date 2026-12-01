import type { AgentTeamInbox, AgentTeamInboxItem, AgentTeamMainInboxItem } from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'

interface WorkspaceRow {
  readonly workspaceId: WorkspaceId
  readonly workspaceTitle: string
}

export interface TeamThreadInboxRow extends WorkspaceRow {
  readonly kind: 'thread'
  readonly item: AgentTeamInboxItem
}

export interface TeamMainInboxRow extends WorkspaceRow {
  readonly kind: 'main'
  readonly item: AgentTeamMainInboxItem
}

export type TeamQueueRow = TeamThreadInboxRow | TeamMainInboxRow
export type InboxSlice = Pick<AgentTeamInbox, 'items' | 'main' | 'recent' | 'hasMore'>

const RECENT_ROWS_LIMIT = 5

export const rowKey = (row: TeamQueueRow): string => row.kind === 'thread' ? row.item.thread.threadRef : row.item.projectRef

function compareByHostInboxOrder(left: TeamQueueRow, right: TeamQueueRow): number {
  return right.item.directCount - left.item.directCount
    || right.item.newestSequence - left.item.newestSequence
    || rowKey(left).localeCompare(rowKey(right))
}

interface InboxWorkspaceRead extends WorkspaceRow {
  readonly result: RemoteResult<AgentTeamInbox>
  readonly lastGood: InboxSlice | undefined
}

export function mergeInboxRows(workspaces: readonly InboxWorkspaceRead[]) {
  const rows: TeamQueueRow[] = []
  const recentRows: TeamThreadInboxRow[] = []
  let truncated = false
  for (const { workspaceId, workspaceTitle, result, lastGood } of workspaces) {
    // A failed read leaves that Workspace's action queue unchanged; a retained partial slice must not look complete.
    const slice = result.ok ? result.value : lastGood
    if (slice === undefined) continue
    truncated ||= slice.hasMore
    for (const item of slice.items) rows.push({ kind: 'thread', workspaceId, workspaceTitle, item })
    for (const item of slice.main) rows.push({ kind: 'main', workspaceId, workspaceTitle, item })
    for (const item of slice.recent) recentRows.push({ kind: 'thread', workspaceId, workspaceTitle, item })
  }
  const firstSuccess = workspaces.find(workspace => workspace.result.ok)?.result
  return {
    // Match the Host's cut: a row retained for a direct notification must not sink below a merely newer row.
    rows: rows.sort(compareByHostInboxOrder),
    // Cap after merging so the way back into recent work doesn't grow with the number of Workspaces.
    recentRows: recentRows.sort(compareByHostInboxOrder).slice(0, RECENT_ROWS_LIMIT),
    humanMemberId: firstSuccess?.ok ? firstSuccess.value.humanMemberId : undefined,
    truncated,
  }
}
