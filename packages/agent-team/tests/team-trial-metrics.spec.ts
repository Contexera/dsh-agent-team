/**
 * `scripts/team-trial-metrics.ts` folds an explicit ledger copy into trial
 * metrics through the Ledger's own replay, so these checks drive real Ledger
 * writes and run them through `calculateTrialMetrics` as the CLI does.
 */
import { SessionId } from '@deepseek-ai/dsh-session'
import { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { describe, expect, it } from 'vitest'
import { AgentTeamLedger, agentTeamHumanActor } from '../src/ledger.ts'
import type { AgentTeamMemberId, AgentTeamOperation, AgentTeamOperationId, AgentTeamRequestId } from '../src/types.ts'
import { calculateTrialMetrics } from '../../../scripts/team-trial-metrics.ts'

const workspaceId = WorkspaceId('workspace:metrics')
const human = agentTeamHumanActor()
const actor = (memberId: AgentTeamMemberId, handle = 'worker') => ({ kind: 'member' as const, memberId, handle })
const operationId = (sequence: number) => `operation:${sequence}` as AgentTeamOperationId
const reminder = (sequence: number, memberId: AgentTeamMemberId): AgentTeamOperation => ({ sequence, operationId: operationId(sequence), previousOperationId: null,
  requestId: `metrics:${sequence}` as AgentTeamRequestId, occurredAt: '2026-10-26T00:00:00.000Z', actor: { kind: 'host', handle: 'host' }, kind: 'team/reminder-raised',
  data: { taskRef: 'task:1', kind: 'stalled', recipient: memberId, baselineSequence: 1,
    inbox: { attention: { set: [], removed: [] }, directMarkers: { added: [], removed: [] }, activityMarkers: { added: [], removed: [] },
      reminderMarkers: { added: [{ memberId, threadRef: 'thread:1', taskRef: 'task:1', kind: 'stalled', sequence, baselineSequence: 1 }], removed: [] } } } } as unknown as AgentTeamOperation)

describe('calculateTrialMetrics', () => {
  it('rejects an operation range that does not start with the initialization record', () => {
    expect(() => calculateTrialMetrics([[operationId(1), reminder(1, 'member:worker' as AgentTeamMemberId)]])).toThrow()
  })

  it('reports an empty ledger copy as zero UTC days', () => {
    expect(calculateTrialMetrics([]).range.utcCalendarDays).toBe(0)
  })

  it('counts deliveries per UTC day, Agent replies, and reminders consumed after invalidation', async () => {
    const records = new Map<AgentTeamOperationId, AgentTeamOperation>()
    const table = { entries: () => records.entries(), put: async (key: AgentTeamOperationId, operation: AgentTeamOperation) => { records.set(key, operation) } } as unknown as ConstructorParameters<typeof AgentTeamLedger>[0]
    let instant = Date.parse('2026-10-24T23:59:00.000Z')
    const ledger = new AgentTeamLedger(table, { rulesVersion: 2, occurredAt: () => new Date(instant++).toISOString() })
    await ledger.initialize()
    const projectRef = (await ledger.createProject({ requestId: 'metrics:project' as AgentTeamRequestId, actor: human, workspaceId, name: 'metrics', description: '', memberIds: [] })).value.project.projectRef
    const memberId = 'member:worker' as AgentTeamMemberId
    const observerId = 'member:observer' as AgentTeamMemberId
    await ledger.addMember({ requestId: 'metrics:member' as AgentTeamRequestId, actor: human, workspaceId, handle: 'worker', description: '', presetId: 'team-member',
      member: { memberId, sessionId: SessionId('session:worker'), workspaceId, handle: 'worker', description: '', presetId: 'team-member', privateMemoryPath: '/tmp/worker', state: 'enabled', model: { provider: 'mock', model: 'mock' } }, projectRefs: [projectRef] })
    await ledger.addMember({ requestId: 'metrics:observer' as AgentTeamRequestId, actor: human, workspaceId, handle: 'observer', description: '', presetId: 'team-member',
      member: { memberId: observerId, sessionId: SessionId('session:observer'), workspaceId, handle: 'observer', description: '', presetId: 'team-member', privateMemoryPath: '/tmp/observer', state: 'enabled', model: { provider: 'mock', model: 'mock' } }, projectRefs: [projectRef] })
    await ledger.addProjectOwner({ requestId: 'metrics:owner' as AgentTeamRequestId, actor: human, workspaceId, projectRef, memberId })
    await ledger.changeAttention({ requestId: 'metrics:observer-follow' as AgentTeamRequestId, actor: actor(observerId, 'observer'), workspaceId, projectRef, action: 'follow' })
    const started = await ledger.startThread({ requestId: 'metrics:thread' as AgentTeamRequestId, actor: actor(memberId), workspaceId, projectRef, kind: 'discussion', body: 'Start' })
    const threadRef = started.value.thread!.threadRef
    await ledger.readThread({ requestId: 'metrics:read' as AgentTeamRequestId, actor: human, workspaceId, threadRef })
    instant = Date.parse('2026-10-26T00:01:00.000Z')
    await ledger.readMainStream({ requestId: 'metrics:main-read' as AgentTeamRequestId, actor: human, workspaceId, projectRef })
    const posted = await ledger.postMainMessage({ requestId: 'metrics:main' as AgentTeamRequestId, actor: human, workspaceId, projectRef, body: '@worker hello' })
    expect(posted.committed).toBe(true)
    await ledger.readMainStream({ requestId: 'metrics:agent-main-read' as AgentTeamRequestId, actor: actor(memberId), workspaceId, projectRef })
    if (posted.value.kind !== 'committed') throw new Error('expected the Human post to commit')
    const reply = await ledger.postMainMessage({ requestId: 'metrics:reply' as AgentTeamRequestId, actor: actor(memberId), workspaceId, projectRef,
      body: 'Done', replyToMessageRef: posted.value.message.messageRef })
    expect(reply.committed).toBe(true)
    const operations = [...records.values()]
    const result = calculateTrialMetrics(operations.map(operation => [operation.operationId, operation]))
    expect(result.range.utcCalendarDays).toBe(3)
    expect(result.delivery.allMembers.immediateNotificationFactsByMember[memberId]).toBe(3)
    expect(result.delivery.allMembers.immediateNotificationFactsByMember[observerId]).toBe(3)
    expect(result.delivery.owners.byUtcDay).toEqual([
      { date: '2026-10-24', memberId, immediateNotificationFacts: 1 },
      { date: '2026-10-26', memberId, immediateNotificationFacts: 2 },
    ])
    expect(result.agentReplies.total).toBe(1)
    expect(result.agentReplies.agentToAgent).toBe(0)

    const task = await ledger.startThread({ requestId: 'metrics:task' as AgentTeamRequestId, actor: human, workspaceId, projectRef,
      kind: 'task', body: 'Work', accountable: memberId })
    if (task.value.kind !== 'committed' || task.value.task === undefined) throw new Error('Task did not commit')
    const taskRef = task.value.task.taskRef
    const read = await ledger.readThread({ requestId: 'metrics:task-read' as AgentTeamRequestId, actor: actor(memberId), workspaceId, taskRef })
    const claimed = await ledger.changeClaim({ requestId: 'metrics:claim' as AgentTeamRequestId, actor: actor(memberId), workspaceId, taskRef,
      baseRevision: read.value.thread.revision, action: 'claim', direction: 'Work' })
    if (claimed.value.kind !== 'committed') throw new Error('Claim did not commit')
    const raised = await ledger.raiseReminder({ taskRef, kind: 'stalled', recipient: memberId, baselineSequence: claimed.value.receipt.sequence },
      Date.parse(claimed.value.receipt.occurredAt) + 86400001, () => 0)
    expect(raised).toBeDefined()
    const progress = await ledger.reply({ requestId: 'metrics:progress' as AgentTeamRequestId, actor: actor(memberId), workspaceId, taskRef,
      baseRevision: claimed.value.thread.revision, body: 'Progress' })
    expect(progress.committed).toBe(true)
    const stale = calculateTrialMetrics([...records.values()].map(operation => [operation.operationId, operation]))
    expect(stale.reminders.staleUnread).toBe(1)
    expect(stale.reminders.visibleUnread).toBe(0)
    await ledger.readThread({ requestId: 'metrics:stale-read' as AgentTeamRequestId, actor: actor(memberId), workspaceId, taskRef })
    const consumed = calculateTrialMetrics([...records.values()].map(operation => [operation.operationId, operation]))
    expect(consumed.reminders.consumedAfterInvalidation).toBe(1)
    expect(consumed.reminders.unread).toBe(0)
  })
})
