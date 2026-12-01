import type { AgentTeamInbox, AgentTeamInboxItem, AgentTeamMainInboxItem } from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { describe, expect, it } from 'vitest'
import { mergeInboxRows, rowKey } from '../src/client/inbox-rows.ts'

const alpha = 'alpha' as WorkspaceId
const beta = 'beta' as WorkspaceId
const actor = { memberId: 'member:human' as AgentTeamInbox['humanMemberId'], name: 'Human' }

function main(workspaceId: WorkspaceId, key: string, directCount: number, newestSequence: number): AgentTeamMainInboxItem {
  return {
    workspaceId, projectRef: `project:${key}` as AgentTeamMainInboxItem['projectRef'], projectName: key,
    unreadCount: 1, directCount, newestSequence, newestOccurredAt: '2026-09-13T04:00:00.000Z', newestActor: actor,
  }
}

function thread(workspaceId: WorkspaceId, key: string, directCount: number, newestSequence: number): AgentTeamInboxItem {
  return {
    ...main(workspaceId, key, directCount, newestSequence),
    thread: { threadRef: `thread:${key}` as AgentTeamInboxItem['thread']['threadRef'], revision: newestSequence },
    liveClaimOwners: [], reminders: [],
  }
}

function read(workspaceId: WorkspaceId, overrides: Partial<AgentTeamInbox> = {}) {
  const value: AgentTeamInbox = {
    items: [], main: [], recent: [], hasMore: false, humanMemberId: actor.memberId,
    totalUnreadCount: 0, totalDirectCount: 0, ...overrides,
  }
  return { workspaceId, workspaceTitle: workspaceId, result: { ok: true as const, value }, lastGood: undefined }
}

describe('mergeInboxRows', () => {
  it('sorts by descending direct count, then descending sequence, then ascending row key across kinds and Workspaces', () => {
    const { rows } = mergeInboxRows([
      read(alpha, { items: [thread(alpha, 'a', 0, 50), thread(alpha, 'z', 1, 8), thread(alpha, 'a', 1, 8)] }),
      read(beta, { items: [thread(beta, 'older', 1, 3)], main: [main(beta, 'middle', 1, 8), main(beta, 'direct', 2, 1)] }),
    ])

    expect(rows.map(rowKey)).toEqual([
      'project:direct', 'project:middle', 'thread:a', 'thread:z', 'thread:older', 'thread:a',
    ])
    expect(rows.map(row => row.workspaceId)).toEqual([beta, beta, alpha, alpha, beta, alpha])
  })

  it('keeps all three last-good slices only for failed Workspaces', () => {
    const lastGood = {
      items: [thread(alpha, 'old-unread', 0, 3)],
      main: [main(alpha, 'old-main', 0, 2)],
      recent: [thread(alpha, 'old-recent', 0, 1)],
      hasMore: false,
    }
    const result = { ok: false as const, error: new RemoteError('gateway/internal', 'read failed', {}) }
    const failed = { workspaceId: alpha, workspaceTitle: 'Renamed', result, lastGood }
    expect(mergeInboxRows([failed])).toMatchObject({ truncated: false, humanMemberId: undefined })

    const healthy = read(beta, { items: [thread(beta, 'fresh', 0, 4)] })
    const merged = mergeInboxRows([failed, { ...healthy, lastGood }, { ...failed, lastGood: undefined }])
    expect(merged.rows.map(rowKey)).toEqual(['thread:fresh', 'thread:old-unread', 'project:old-main'])
    expect(merged.recentRows.map(rowKey)).toEqual(['thread:old-recent'])
    expect(merged.recentRows[0]?.workspaceTitle).toBe('Renamed')
    expect(merged.humanMemberId).toBe(actor.memberId)
    expect(merged.truncated).toBe(false)
  })

  it('keeps a failed Workspace’s capped verdict even when another Workspace refreshes uncapped', () => {
    const capped = read(alpha, { hasMore: true })
    const failed = {
      ...capped,
      result: { ok: false as const, error: new RemoteError('gateway/internal', 'read failed', {}) },
      lastGood: capped.result.value,
    }
    const healthy = read(beta)
    expect(mergeInboxRows([failed]).truncated).toBe(true)
    expect(mergeInboxRows([failed, healthy]).truncated).toBe(true)
    expect(mergeInboxRows([{ ...read(alpha), lastGood: failed.lastGood }, healthy]).truncated).toBe(false)
  })

  it('caps recents globally without inferring unread truncation from the cap', () => {
    const first = read(alpha, { recent: [1, 3, 5].map(n => thread(alpha, String(n), 0, n)) })
    const second = read(beta, { recent: [2, 4, 6].map(n => thread(beta, String(n), 0, n)) })
    const merged = mergeInboxRows([first, second])

    expect(merged.recentRows.map(rowKey)).toEqual(['thread:6', 'thread:5', 'thread:4', 'thread:3', 'thread:2'])
    expect(merged.truncated).toBe(false)
    expect(mergeInboxRows([first, read(beta, { hasMore: true })]).truncated).toBe(true)
  })

  it('returns empty lists and no Human with no Workspaces', () => {
    expect(mergeInboxRows([])).toEqual({ rows: [], recentRows: [], humanMemberId: undefined, truncated: false })
  })
})
