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

  async function createFixture() {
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
    return { ledger, records, projectRef, memberId, observerId,
      setTime: (date: string) => { instant = Date.parse(date) },
      metrics: () => calculateTrialMetrics([...records.entries()]) }
  }

  it('counts deliveries per UTC day, Agent replies, and reminders consumed after invalidation', async () => {
    const { ledger, records, projectRef, memberId, observerId, setTime, metrics } = await createFixture()
    await ledger.addProjectOwner({ requestId: 'metrics:owner' as AgentTeamRequestId, actor: human, workspaceId, projectRef, memberId })
    await ledger.changeAttention({ requestId: 'metrics:observer-follow' as AgentTeamRequestId, actor: actor(observerId, 'observer'), workspaceId, projectRef, action: 'follow' })
    const started = await ledger.startThread({ requestId: 'metrics:thread' as AgentTeamRequestId, actor: actor(memberId), workspaceId, projectRef, kind: 'discussion', body: 'Start' })
    const threadRef = started.value.thread!.threadRef
    await ledger.readThread({ requestId: 'metrics:read' as AgentTeamRequestId, actor: human, workspaceId, threadRef })
    setTime('2026-10-26T00:01:00.000Z')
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
    expect(result.delivery.allMembers.immediateNotificationFactsByMember[memberId]).toBe(2)
    expect(result.delivery.allMembers.immediateNotificationFactsByMember[observerId]).toBe(3)
    expect(result.delivery.owners.byUtcDay).toEqual([
      { date: '2026-10-24', memberId, immediateNotificationFacts: 1 },
      { date: '2026-10-26', memberId, immediateNotificationFacts: 1 },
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
    setTime('2026-10-27T00:02:00.000Z')
    const raised = await ledger.raiseReminder({ taskRef, kind: 'stalled', recipient: memberId, baselineSequence: claimed.value.receipt.sequence },
      Date.parse(claimed.value.receipt.occurredAt) + 86400001, () => 0)
    expect(raised).toBeDefined()
    expect(metrics().delivery.owners.byUtcDay).toContainEqual(
      { date: '2026-10-27', memberId, immediateNotificationFacts: 1 },
    )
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

  it('attributes Main stream posts and deliveries across grants and withdrawals', async () => {
    const { ledger, projectRef, memberId, setTime, metrics } = await createFixture()
    const project = { workspaceId, projectRef }
    const exchange = async (phase: string) => {
      await ledger.readMainStream({ ...project, requestId: `metrics:${phase}-human-read` as AgentTeamRequestId, actor: human })
      expect((await ledger.postMainMessage({ ...project, requestId: `metrics:${phase}-mention` as AgentTeamRequestId, actor: human, body: '@worker status?' })).committed).toBe(true)
      const read = await ledger.readMainStream({ ...project, requestId: `metrics:${phase}-worker-read` as AgentTeamRequestId, actor: actor(memberId) })
      expect((await ledger.postMainMessage({ ...project, requestId: `metrics:${phase}-post` as AgentTeamRequestId, actor: actor(memberId), body: 'Status update' })).committed).toBe(true)
      return read.value.entries.filter(entry => entry.unread).map(entry => entry.kind)
    }

    await exchange('before')
    setTime('2026-10-25T00:01:00.000Z')
    expect((await ledger.addProjectOwner({ ...project, requestId: 'metrics:grant' as AgentTeamRequestId, actor: human, memberId })).committed).toBe(true)
    expect(await exchange('during')).toEqual(['activity', 'message'])
    expect(metrics().mainStream.nonOwnerPosts).toBe(1)
    const duringGrant = metrics().delivery.owners.byUtcDay

    setTime('2026-10-26T00:01:00.000Z')
    expect((await ledger.removeProjectOwner({ ...project, requestId: 'metrics:withdraw' as AgentTeamRequestId, actor: human, memberId })).committed).toBe(true)
    await exchange('after')
    expect(metrics().mainStream.nonOwnerPosts).toBe(2)
    const afterWithdrawal = metrics().delivery.owners.byUtcDay
    expect(afterWithdrawal).toEqual([
      { date: '2026-10-25', memberId, immediateNotificationFacts: 2 },
    ])
    expect(duringGrant).toEqual(afterWithdrawal)
  })

  it('counts ordinary replies only while the recipient follows the Thread', async () => {
    const { ledger, projectRef, memberId, metrics } = await createFixture()
    const started = await ledger.startThread({ requestId: 'metrics:thread' as AgentTeamRequestId, actor: human, workspaceId, projectRef,
      kind: 'discussion', body: 'Start' })
    const threadRef = started.value.thread!.threadRef
    const send = async (phase: string) => {
      const read = await ledger.readThread({ requestId: `metrics:${phase}-read` as AgentTeamRequestId, actor: human, workspaceId, threadRef })
      expect((await ledger.reply({ requestId: `metrics:${phase}-reply` as AgentTeamRequestId, actor: human, workspaceId, threadRef,
        baseRevision: read.value.thread.revision, body: 'Ordinary reply' })).committed).toBe(true)
    }

    await send('before')
    expect((await ledger.changeAttention({ requestId: 'metrics:follow' as AgentTeamRequestId, actor: actor(memberId), workspaceId, threadRef, action: 'follow' })).committed).toBe(true)
    await send('during')
    expect(metrics().delivery.allMembers.immediateNotificationFactsByMember[memberId]).toBe(1)

    expect((await ledger.changeAttention({ requestId: 'metrics:unfollow' as AgentTeamRequestId, actor: actor(memberId), workspaceId, threadRef, action: 'unfollow' })).committed).toBe(true)
    await send('after')
    expect(metrics().delivery.allMembers.immediateNotificationFactsByMember[memberId]).toBe(1)
  })

  it('counts a reply mentioning a follower once even after the follower leaves', async () => {
    const { ledger, projectRef, memberId, metrics } = await createFixture()
    const started = await ledger.startThread({ requestId: 'metrics:thread' as AgentTeamRequestId, actor: human, workspaceId, projectRef,
      kind: 'discussion', body: 'Start' })
    const thread = { workspaceId, threadRef: started.value.thread!.threadRef }
    const worker = { ...thread, actor: actor(memberId) }
    expect((await ledger.changeAttention({ ...worker, requestId: 'metrics:follow' as AgentTeamRequestId, action: 'follow' })).committed).toBe(true)

    const read = await ledger.readThread({ ...thread, requestId: 'metrics:read' as AgentTeamRequestId, actor: human })
    expect((await ledger.reply({ ...thread, requestId: 'metrics:mention' as AgentTeamRequestId, actor: human,
      baseRevision: read.value.thread.revision, body: '@worker status?' })).committed).toBe(true)
    const preview = ledger.previewThreadRead({ ...worker, requestId: 'metrics:preview' as AgentTeamRequestId })
    expect(preview.facts.filter(fact => fact.unread).map(fact => fact.direct)).toEqual([true])

    expect((await ledger.changeAttention({ ...worker, requestId: 'metrics:unfollow' as AgentTeamRequestId, action: 'unfollow' })).committed).toBe(true)
    expect(metrics().delivery.allMembers.immediateNotificationFactsByMember[memberId]).toBe(1)
  })
})
