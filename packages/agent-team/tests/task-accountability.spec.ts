import { describe, expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { MemoryMediaPool } from './helpers/memory-backend.ts'
import { openTestLedger, openTestTable } from './helpers/ledger-harness.ts'
import { AGENT_TEAM_HUMAN_MEMBER_ID, AgentTeamLedger, TASK_BOARD_FINISHED_PER_PROJECT, agentTeamHumanActor } from '../src/ledger.ts'
import { agentTeamDomainSpec } from '../src/spec.ts'
import type { AgentTeamHumanActor, AgentTeamMemberActor, AgentTeamMemberId, AgentTeamOperation, AgentTeamOperationId, AgentTeamRequestId, AgentTeamTask } from '../src/types.ts'

const alpha = WorkspaceId('workspace:alpha')
const human = agentTeamHumanActor()
let counter = 0
const requestId = (label: string) => `test:accountability:${label}:${++counter}` as AgentTeamRequestId

async function seed(options?: { readonly validateLedger?: boolean }) {
  const { pool, table, ledger } = await openTestLedger({
    ledgerOptions: { rulesVersion: 2 },
    initialize: true,
    ...(options?.validateLedger !== undefined ? { validateLedger: options.validateLedger } : {}),
  })
  const projectRef = (await ledger.createProject({ requestId: requestId('project'), actor: human, workspaceId: alpha, name: 'delivery', description: '', memberIds: [] })).value.project.projectRef
  const add = async (name: string) => {
    const memberId = `member:${name}` as AgentTeamMemberId
    const member = { memberId, sessionId: SessionId(`session:${name}`), workspaceId: alpha, handle: name, description: '', presetId: 'team-member', model: { provider: 'mock', model: 'mock' }, privateMemoryPath: `/tmp/${name}`, state: 'enabled' as const }
    await ledger.addMember({ requestId: requestId(`add-${name}`), actor: human, member, handle: name, description: '', presetId: 'team-member', workspaceId: alpha, projectRefs: [projectRef], model: { provider: 'mock', model: 'mock' }})
    await ledger.addProjectOwner({ requestId: requestId(`own-${name}`), actor: human, workspaceId: alpha, projectRef, memberId })
    return { memberId, actor: { kind: 'member', memberId, handle: name } as AgentTeamMemberActor }
  }
  return { pool, table, ledger, projectRef, owner: await add('owner'), reviewer: await add('reviewer') }
}

type Seeded = Awaited<ReturnType<typeof seed>>
async function startTask(team: Seeded, actor: AgentTeamHumanActor | AgentTeamMemberActor = human, accountable?: AgentTeamMemberId) {
  const result = await team.ledger.startThread({ requestId: requestId('task'), actor, workspaceId: alpha, projectRef: team.projectRef,
    kind: 'task', body: 'Ship the change', ...(accountable === undefined ? {} : { accountable }) })
  const value = result.value
  if (value.kind !== 'committed' || value.task === undefined) throw new Error('Task did not commit')
  return { ...value, task: value.task }
}
async function readTask(team: Seeded, task: AgentTeamTask, actor: AgentTeamMemberActor | typeof human) {
  return (await team.ledger.readThread({ requestId: requestId('read'), actor, workspaceId: alpha, taskRef: task.taskRef })).value
}

function taskPublicState(ledger: AgentTeamLedger, actor: AgentTeamHumanActor | AgentTeamMemberActor, taskRef: AgentTeamTask['taskRef']) {
  const history = ledger.threadHistory(actor, { workspaceId: alpha, taskRef })
  return {
    task: history.task,
    claims: history.claims,
    activities: history.facts.flatMap(fact => fact.kind === 'activity' ? [fact.activity] : []),
    attention: ledger.attentionStatus(actor, { workspaceId: alpha, taskRef }).attention,
  }
}

function expectColdReplayMatches(team: Seeded, taskRef: AgentTeamTask['taskRef']) {
  const cold = new AgentTeamLedger(team.table, { rulesVersion: 2 })
  for (const actor of [human, team.owner.actor, team.reviewer.actor]) {
    expect(taskPublicState(cold, actor, taskRef)).toEqual(taskPublicState(team.ledger, actor, taskRef))
  }
}

async function claim(team: Seeded, task: AgentTeamTask, actor: AgentTeamMemberActor, state: 'active' | 'done' | 'released' = 'active') {
  const read = await readTask(team, task, actor)
  const created = await team.ledger.changeClaim({ requestId: requestId('claim'), actor, workspaceId: alpha, taskRef: task.taskRef,
    baseRevision: read.thread.revision, action: 'claim', direction: `work by ${actor.handle}` })
  if (created.value.kind !== 'committed') throw new Error('Claim did not commit')
  if (state === 'active') return created.value
  const readAgain = await readTask(team, created.value.task, actor)
  const changed = await team.ledger.changeClaim({ requestId: requestId(state), actor, workspaceId: alpha, taskRef: task.taskRef,
    baseRevision: readAgain.thread.revision, action: state === 'released' ? 'release' : state, claimRef: created.value.claim.claimRef })
  if (changed.value.kind !== 'committed') throw new Error('Claim close did not commit')
  return changed.value
}

describe('Task accountability in final rules version 2', () => {
  it('separates the accountable, the executor and an independent verifier through accept, reopen and transfer', async () => {
    const team = await seed()
    const started = await startTask(team, team.owner.actor)
    expect(started.task).toMatchObject({ accountable: team.owner.memberId, sourceThreadRefs: [], status: 'todo' })
    expect(team.ledger.threadHistory(human, { workspaceId: alpha, taskRef: started.task.taskRef }).facts
      .map(fact => fact.kind === 'message' ? 'message' : fact.activity.kind))
      .toEqual(['message', 'promote'])
    expect(team.ledger.taskBoard(team.owner.actor, { workspaceId: alpha, mine: true }).open[0])
      .toMatchObject({ relation: 'accountable', needsAcceptance: false, accountableOwner: { memberId: team.owner.memberId, name: 'owner' } })

    await expect(team.ledger.changeTask({ requestId: requestId('early-agent-accept'), actor: team.owner.actor, workspaceId: alpha,
      taskRef: started.task.taskRef, action: 'accept', baseRevision: started.thread.revision })).rejects.toThrow(/only an in_review/)
    const done = await claim(team, started.task, team.owner.actor, 'done')
    expect(done.task.status).toBe('in_review')
    await expect(team.ledger.changeTask({ requestId: requestId('self-accept'), actor: team.owner.actor, workspaceId: alpha,
      taskRef: done.task.taskRef, action: 'accept', baseRevision: done.thread.revision })).rejects.toThrow(/self_acceptance_forbidden/)
    expect(team.ledger.inbox(human, { workspaceId: alpha }).items[0]).toMatchObject({ directCount: 1 })

    const humanRead = await readTask(team, done.task, human)
    const accepted = await team.ledger.changeTask({ requestId: requestId('human-accept'), actor: human, workspaceId: alpha,
      taskRef: done.task.taskRef, action: 'accept', baseRevision: humanRead.thread.revision })
    expect(accepted.value.kind === 'committed' && accepted.value.task.status).toBe('done')
    const humanReopenRead = await readTask(team, done.task, human)
    const ownerReopenAttempt = await team.ledger.changeTask({ requestId: requestId('owner-reopen'), actor: team.owner.actor, workspaceId: alpha,
      taskRef: done.task.taskRef, action: 'reopen', baseRevision: humanReopenRead.thread.revision })
    expect(ownerReopenAttempt.value.kind).toBe('unread_required')
    const ownerRead = await readTask(team, done.task, team.owner.actor)
    const reopened = await team.ledger.changeTask({ requestId: requestId('owner-reopen-2'), actor: team.owner.actor, workspaceId: alpha,
      taskRef: done.task.taskRef, action: 'reopen', baseRevision: ownerRead.thread.revision })
    if (reopened.value.kind !== 'committed') throw new Error('reopen did not commit')

    const ownerTransferRead = await readTask(team, reopened.value.task, team.owner.actor)
    const transferId = requestId('transfer')
    const transferred = await team.ledger.transferTask({ requestId: transferId, actor: team.owner.actor, workspaceId: alpha,
      taskRef: reopened.value.task.taskRef, target: team.reviewer.memberId, baseRevision: ownerTransferRead.thread.revision })
    if (transferred.value.kind !== 'committed') throw new Error('transfer did not commit')
    expect(transferred.value.task.accountable).toBe(team.reviewer.memberId)
    expect(team.ledger.attentionStatus(team.reviewer.actor, { workspaceId: alpha, taskRef: reopened.value.task.taskRef }).attention).toBeDefined()
    expect(team.ledger.memberInbox(team.reviewer.actor, {}).items[0]).toMatchObject({ directCount: 1 })
    const retry = await team.ledger.transferTask({ requestId: transferId, actor: team.owner.actor, workspaceId: alpha,
      taskRef: reopened.value.task.taskRef, target: team.reviewer.memberId, baseRevision: ownerTransferRead.thread.revision })
    expect(retry.committed).toBe(false)
    expect(retry.value).toMatchObject({ task: { accountable: team.reviewer.memberId } })
    new AgentTeamLedger(team.table, { rulesVersion: 2 }).validate()
    const cold = new AgentTeamLedger(team.table, { rulesVersion: 2 })
    expect(() => cold.validate()).not.toThrow()
    expect(cold.taskBoard(team.reviewer.actor, { workspaceId: alpha, mine: true }).open[0]?.task.accountable).toBe(team.reviewer.memberId)
  })

  it('notifies only the eligible verifier and returns open Tasks atomically when an owner leaves', async () => {
    const team = await seed()
    const started = await startTask(team, human, team.owner.memberId)
    await claim(team, started.task, team.owner.actor, 'released')
    const second = await startTask(team, team.owner.actor)
    await team.ledger.removeProjectOwner({ requestId: requestId('remove-owner'), actor: human, workspaceId: alpha,
      projectRef: team.projectRef, memberId: team.owner.memberId })
    for (const taskRef of [started.task.taskRef, second.task.taskRef]) expect(team.ledger.getTask(taskRef)?.accountable).toBe(AGENT_TEAM_HUMAN_MEMBER_ID)
    const facts = team.ledger.threadHistory(human, { workspaceId: alpha, taskRef: second.task.taskRef }).facts
    expect(facts.at(-1)).toMatchObject({ kind: 'activity', activity: { kind: 'transfer', from: team.owner.memberId, to: AGENT_TEAM_HUMAN_MEMBER_ID } })
    new AgentTeamLedger(team.table, { rulesVersion: 2 }).validate()
  })

  it('derives the same Task, Claim, activity and Attention outcomes on write and cold replay', async () => {
    const team = await seed()

    const direct = await startTask(team, human, team.owner.memberId)
    const directAcceptedResult = await team.ledger.changeTask({ requestId: requestId('direct-accept'), actor: human, workspaceId: alpha,
      taskRef: direct.task.taskRef, action: 'accept', baseRevision: direct.thread.revision })
    if (directAcceptedResult.value.kind !== 'committed') throw new Error('direct acceptance did not commit')
    expect(directAcceptedResult.value).toMatchObject({
      task: { resolution: 'accepted', status: 'done' }, claims: [],
      activity: { kind: 'accept', acceptedClaimRefs: [] },
    })
    expect(directAcceptedResult.value.activity.completedClaimRefs).toBeUndefined()
    expectColdReplayMatches(team, direct.task.taskRef)

    const early = await startTask(team, team.owner.actor)
    const earlyClaim = await claim(team, early.task, team.owner.actor)
    const earlyAcceptedResult = await team.ledger.changeTask({ requestId: requestId('early-accept'), actor: human, workspaceId: alpha,
      taskRef: early.task.taskRef, action: 'accept', baseRevision: earlyClaim.thread.revision })
    if (earlyAcceptedResult.value.kind !== 'committed') throw new Error('early acceptance did not commit')
    expect(earlyAcceptedResult.value).toMatchObject({
      task: { resolution: 'accepted', status: 'done' },
      claims: [expect.objectContaining({ claimRef: earlyClaim.claim.claimRef, state: 'done' })],
      activity: { kind: 'accept', completedClaimRefs: [earlyClaim.claim.claimRef], acceptedClaimRefs: [earlyClaim.claim.claimRef] },
    })
    expectColdReplayMatches(team, early.task.taskRef)

    const normal = await startTask(team, team.reviewer.actor)
    const normalDone = await claim(team, normal.task, team.reviewer.actor, 'done')
    const normalReview = await readTask(team, normalDone.task, human)
    const normalAcceptedResult = await team.ledger.changeTask({ requestId: requestId('normal-accept'), actor: human, workspaceId: alpha,
      taskRef: normal.task.taskRef, action: 'accept', baseRevision: normalReview.thread.revision })
    if (normalAcceptedResult.value.kind !== 'committed') throw new Error('normal acceptance did not commit')
    expect(normalAcceptedResult.value).toMatchObject({
      task: { resolution: 'accepted', status: 'done' },
      claims: [expect.objectContaining({ claimRef: normalDone.claim.claimRef, state: 'done' })],
      activity: { kind: 'accept', acceptedClaimRefs: [normalDone.claim.claimRef] },
    })
    expect(normalAcceptedResult.value.activity.completedClaimRefs).toBeUndefined()
    expectColdReplayMatches(team, normal.task.taskRef)

    const reopenedResult = await team.ledger.changeTask({ requestId: requestId('reopen'), actor: human, workspaceId: alpha,
      taskRef: normal.task.taskRef, action: 'reopen', baseRevision: normalAcceptedResult.value.thread.revision })
    if (reopenedResult.value.kind !== 'committed') throw new Error('reopen did not commit')
    expect(reopenedResult.value).toMatchObject({
      task: { resolution: 'open', status: 'in_review' },
      claims: [expect.objectContaining({ claimRef: normalDone.claim.claimRef, state: 'done' })],
      activity: { kind: 'reopen' },
    })
    expectColdReplayMatches(team, normal.task.taskRef)

    const closing = await startTask(team, team.owner.actor)
    const closingClaim = await claim(team, closing.task, team.owner.actor)
    const closedResult = await team.ledger.changeTask({ requestId: requestId('close'), actor: human, workspaceId: alpha,
      taskRef: closing.task.taskRef, action: 'close', baseRevision: closingClaim.thread.revision })
    if (closedResult.value.kind !== 'committed') throw new Error('close did not commit')
    expect(closedResult.value).toMatchObject({
      task: { resolution: 'closed', status: 'closed' },
      claims: [expect.objectContaining({ claimRef: closingClaim.claim.claimRef, state: 'released' })],
      activity: { kind: 'close', releasedClaimRefs: [closingClaim.claim.claimRef] },
    })
    expectColdReplayMatches(team, closing.task.taskRef)
  })

  it('rejects a recorded Task status that disagrees with its lifecycle action', async () => {
    const team = await seed({ validateLedger: false })
    const started = await startTask(team, human, team.owner.memberId)
    const acceptedResult = await team.ledger.changeTask({ requestId: requestId('tampered-accept'), actor: human, workspaceId: alpha,
      taskRef: started.task.taskRef, action: 'accept', baseRevision: started.thread.revision })
    if (acceptedResult.value.kind !== 'committed') throw new Error('acceptance did not commit')
    const accepted = acceptedResult.value

    const records = team.pool.media.get('agent_team')!.tables.get('operations')!
    const acceptedRecord = [...records.entries()].flatMap(([key, operation]) => {
      const typed = operation as AgentTeamOperation
      return typed.kind === 'team/task-changed' && typed.data.activity.activityRef === accepted.activity.activityRef
        ? [[key as AgentTeamOperationId, typed] as const] : []
    })[0]
    if (acceptedRecord === undefined) throw new Error('accepted Task operation was not recorded')
    const [key, operation] = acceptedRecord
    await team.table.put(key, { ...operation, data: { ...operation.data, task: { ...operation.data.task, status: 'todo' } } } as AgentTeamOperation)

    expect(() => new AgentTeamLedger(team.table, { rulesVersion: 2 })).toThrow(/invalid Task state transition/)
  })

  it('bars a released executor from accepting, gates close on the accountable, and refuses invalid transfer targets', async () => {
    const team = await seed()
    const started = await startTask(team, team.owner.actor)
    // The owner claims, hands the work off, and takes it back done by another executor:
    // holding a Claim EVER — released included — bars acceptance for good.
    await claim(team, started.task, team.owner.actor, 'released')
    const done = await claim(team, started.task, team.reviewer.actor, 'done')
    expect(done.task.status).toBe('in_review')
    await expect(team.ledger.changeTask({ requestId: requestId('released-accept'), actor: team.owner.actor, workspaceId: alpha,
      taskRef: started.task.taskRef, action: 'accept', baseRevision: done.thread.revision })).rejects.toThrow(/self_acceptance_forbidden/)
    // Close belongs to the Human or the current accountable: a fellow owner is neither.
    await expect(team.ledger.changeTask({ requestId: requestId('stray-close'), actor: team.reviewer.actor, workspaceId: alpha,
      taskRef: started.task.taskRef, action: 'close', baseRevision: done.thread.revision })).rejects.toThrow(/accountable_owner_required/)
    const ownerRead = await readTask(team, done.task, team.owner.actor)
    const closed = await team.ledger.changeTask({ requestId: requestId('owner-close'), actor: team.owner.actor, workspaceId: alpha,
      taskRef: started.task.taskRef, action: 'close', baseRevision: ownerRead.thread.revision })
    expect(closed.value.kind === 'committed' && closed.value.task.resolution).toBe('closed')
    // A transfer target must be a current Project owner or the Human.
    await team.ledger.addMember({ requestId: requestId('add-outsider'), actor: human, workspaceId: alpha,
      member: { memberId: 'member:outsider' as AgentTeamMemberId, sessionId: SessionId('session:outsider'), workspaceId: alpha,
        handle: 'outsider', description: '', presetId: 'team-member', model: { provider: 'mock', model: 'mock' }, privateMemoryPath: '/tmp/outsider', state: 'enabled' },
      handle: 'outsider', description: '', presetId: 'team-member', projectRefs: [team.projectRef], model: { provider: 'mock', model: 'mock' }})
    const humanRead = await readTask(team, closed.value.kind === 'committed' ? closed.value.task : started.task, human)
    await expect(team.ledger.transferTask({ requestId: requestId('bad-target'), actor: human, workspaceId: alpha,
      taskRef: started.task.taskRef, target: 'member:outsider' as AgentTeamMemberId, baseRevision: humanRead.thread.revision })).rejects.toThrow(/accountable_target_invalid/)
    expect(() => new AgentTeamLedger(team.table, { rulesVersion: 2 }).validate()).not.toThrow()
  })

  it('keeps accountability through suspension, returns Tasks from every owner when a Project archives, and mends an invalid accountable before reopen', async () => {
    const team = await seed()
    const suspendedTask = await startTask(team, team.owner.actor)
    await team.ledger.suspendMember({ requestId: requestId('suspend'), actor: human, memberId: team.owner.memberId })
    expect(team.ledger.getTask(suspendedTask.task.taskRef)?.accountable).toBe(team.owner.memberId)
    expect(() => new AgentTeamLedger(team.table, { rulesVersion: 2 }).validate()).not.toThrow()

    const reviewerTask = await startTask(team, human, team.reviewer.memberId)
    await team.ledger.archiveProject({ requestId: requestId('archive'), actor: human, workspaceId: alpha, projectRef: team.projectRef })
    expect(team.ledger.getTask(suspendedTask.task.taskRef)?.accountable).toBe(AGENT_TEAM_HUMAN_MEMBER_ID)
    expect(team.ledger.getTask(reviewerTask.task.taskRef)?.accountable).toBe(AGENT_TEAM_HUMAN_MEMBER_ID)
    expect(() => new AgentTeamLedger(team.table, { rulesVersion: 2 }).validate()).not.toThrow()

    // A finished Task keeps its accountable through owner removal; reopen then
    // refuses until the Human mends the responsibility by transferring it.
    const second = await seed()
    const finished = await startTask(second, second.owner.actor)
    const done = await claim(second, finished.task, second.owner.actor, 'done')
    const readForAccept = await readTask(second, done.task, human)
    await second.ledger.changeTask({ requestId: requestId('accept'), actor: human, workspaceId: alpha,
      taskRef: finished.task.taskRef, action: 'accept', baseRevision: readForAccept.thread.revision })
    await second.ledger.removeProjectOwner({ requestId: requestId('remove'), actor: human, workspaceId: alpha,
      projectRef: second.projectRef, memberId: second.owner.memberId })
    expect(second.ledger.getTask(finished.task.taskRef)?.accountable).toBe(second.owner.memberId)
    const blockedRead = await readTask(second, second.ledger.getTask(finished.task.taskRef)!, human)
    await expect(second.ledger.changeTask({ requestId: requestId('blocked-reopen'), actor: human, workspaceId: alpha,
      taskRef: finished.task.taskRef, action: 'reopen', baseRevision: blockedRead.thread.revision })).rejects.toThrow(/accountable_target_invalid/)
    await second.ledger.transferTask({ requestId: requestId('mend'), actor: human, workspaceId: alpha,
      taskRef: finished.task.taskRef, target: second.reviewer.memberId, baseRevision: blockedRead.thread.revision })
    const mended = await readTask(second, second.ledger.getTask(finished.task.taskRef)!, second.reviewer.actor)
    const reopened = await second.ledger.changeTask({ requestId: requestId('reopen'), actor: second.reviewer.actor, workspaceId: alpha,
      taskRef: finished.task.taskRef, action: 'reopen', baseRevision: mended.thread.revision })
    expect(reopened.value.kind === 'committed' && reopened.value.task.resolution).toBe('open')
    expect(() => new AgentTeamLedger(second.table, { rulesVersion: 2 }).validate()).not.toThrow()
  })

  it('places a sourced Task card in its discussion without making it unread or revising that discussion', async () => {
    const team = await seed()
    const discussion = await team.ledger.startThread({ requestId: requestId('discussion'), actor: team.owner.actor, workspaceId: alpha,
      projectRef: team.projectRef, kind: 'discussion', body: 'Discuss the approach' })
    if (discussion.value.kind !== 'committed') throw new Error('discussion did not commit')
    const sourceRef = discussion.value.thread.threadRef
    const revision = discussion.value.thread.revision
    const task = await team.ledger.startThread({ requestId: requestId('sourced-task'), actor: team.owner.actor, workspaceId: alpha,
      projectRef: team.projectRef, kind: 'task', body: 'Implement it', sourceThreadRefs: [sourceRef] })
    if (task.value.kind !== 'committed' || task.value.task === undefined) throw new Error('Task did not commit')
    const committedTask = { ...task.value, task: task.value.task }
    const discussionHistory = team.ledger.threadHistory(team.owner.actor, { workspaceId: alpha, threadRef: sourceRef })
    expect(discussionHistory.thread.revision).toBe(revision)
    // The card is the Main stream's own projection, stamped with the sequence that created the Task: one builder, so the
    // discussion, the feed and the panel cannot describe one Task differently.
    expect(discussionHistory.taskCards).toEqual([{
      sequence: committedTask.message.sequence,
      card: expect.objectContaining({
        threadRef: committedTask.thread.threadRef,
        anchor: expect.objectContaining({ preview: 'Implement it', sender: team.owner.memberId }),
        task: expect.objectContaining({ taskRef: committedTask.task.taskRef, taskNumber: 1, status: 'todo',
          resolution: 'open', accountable: team.owner.memberId, liveClaimOwners: [] }),
      }),
    }])
    expect(team.ledger.mainStreamHistory(team.owner.actor, { workspaceId: alpha, projectRef: team.projectRef }).entries
      .some(entry => entry.kind === 'thread-card' && entry.card.threadRef === task.value.thread.threadRef)).toBe(false)
    // A card belongs to the discussion that sourced its Task, not to every discussion in the Project.
    const unrelated = await team.ledger.startThread({ requestId: requestId('unrelated'), actor: team.owner.actor, workspaceId: alpha,
      projectRef: team.projectRef, kind: 'discussion', body: 'A discussion that sourced nothing' })
    if (unrelated.value.kind !== 'committed') throw new Error('unrelated discussion did not commit')
    expect(team.ledger.threadHistory(team.owner.actor, { workspaceId: alpha, threadRef: unrelated.value.thread.threadRef }).taskCards).toEqual([])
    await expect(team.ledger.startThread({ requestId: requestId('invalid-source'), actor: team.owner.actor, workspaceId: alpha,
      projectRef: team.projectRef, kind: 'task', body: 'Invalid source', sourceThreadRefs: [committedTask.thread.threadRef] })).rejects.toThrow(/must be a discussion/)
  })

  it('preserves the original links when a source discussion itself becomes a Task, including cold replay', async () => {
    const team = await seed()
    const base = { actor: human, workspaceId: alpha, projectRef: team.projectRef }
    const source = (await team.ledger.startThread({ ...base, requestId: requestId('source'), kind: 'discussion', body: 'Plan' })).value
    if (source.kind !== 'committed') throw new Error('source not committed')
    const { threadRef, revision: baseRevision } = source.thread
    const result = (await team.ledger.startThread({ ...base, requestId: requestId('work'), kind: 'task',
      body: 'Ship it', sourceThreadRefs: [threadRef] })).value
    if (result.kind !== 'committed' || !result.task) throw new Error('Task not committed')
    const scopesForLastWrite = () => team.ledger.changeScopesOf([...team.table.entries()].at(-1)![1])
    expect(scopesForLastWrite()).toContainEqual({ kind: 'thread', threadRef })
    const promoted = await team.ledger.promoteThread({ ...base, requestId: requestId('promote'), threadRef, baseRevision })
    expect(promoted.value.kind).toBe('committed')
    expect(scopesForLastWrite()).toContainEqual({ kind: 'thread', threadRef: result.task.threadRef })
    await team.ledger.changeTask({ ...base, requestId: requestId('close'), taskRef: result.task.taskRef,
      baseRevision: result.thread.revision, action: 'close' })
    expect(scopesForLastWrite()).toContainEqual({ kind: 'thread', threadRef })
    for (const ledger of [team.ledger, new AgentTeamLedger(team.table, { rulesVersion: 2 })]) {
      const parent = ledger.threadHistory(human, { workspaceId: alpha, threadRef })
      expect(parent.task).toBeDefined()
      expect(parent.taskCards?.map(row => row.card.task.taskRef)).toEqual([result.task.taskRef])
      expect(parent.taskCards?.[0]?.card.task.status).toBe('closed')
      const child = ledger.threadHistory(human, { workspaceId: alpha, taskRef: result.task.taskRef })
      expect(child.sources).toMatchObject([{ kind: 'thread', ref: threadRef, taskRef: parent.task!.taskRef, preview: 'Plan' }])
    }
  })

  it('replays the 06/07 dev shapes: a Task start without its creation activity and a Claim release without responsibility markers', async () => {
    // Before the creation activity and the responsibility markers existed,
    // the unreleased dev builds of this train wrote these exact records; a
    // dev ledger carrying them must open on the final build, replayed as
    // written rather than re-judged by rules those builds never ran.
    const team = await seed()
    // The reviewer is accountable and never touches a Claim, so the recorded
    // release carries the new responsibility marker the rewrite strips.
    const started = await startTask(team, human, team.reviewer.memberId)
    await claim(team, started.task, team.owner.actor, 'released')
    expect(team.ledger.getTask(started.task.taskRef)).toMatchObject({ status: 'todo', accountable: team.reviewer.memberId })

    const emptyDelta = { attention: { set: [], removed: [] }, directMarkers: { added: [], removed: [] }, activityMarkers: { added: [], removed: [] } }
    const records = [...team.pool.media.get('agent_team')!.tables.get('operations')!.entries()].map(([key, operation]) => {
      const changed = operation as AgentTeamOperation
      if (changed.kind === 'team/thread-started' && changed.data.activity !== undefined) {
        const { activity: _stripped, ...data } = changed.data
        return [key, { ...changed, data: { ...data, inbox: {
          attention: { set: [{ memberId: AGENT_TEAM_HUMAN_MEMBER_ID, threadRef: changed.data.thread.threadRef,
            startSequence: changed.sequence, readThroughSequence: changed.sequence - 1 }], removed: [] },
          directMarkers: { added: [], removed: [] }, activityMarkers: { added: [], removed: [] },
        } } }] as [string, unknown]
      }
      if (changed.kind === 'team/claim-released' && changed.data.inbox.activityMarkers.added.length > 0) {
        const ownAttention = changed.data.inbox.attention.set.length > 0 ? changed.data.inbox.attention : emptyDelta.attention
        return [key, { ...changed, data: { ...changed.data, inbox: { attention: ownAttention,
          directMarkers: { added: [], removed: [] }, activityMarkers: { added: [], removed: [] } } } }] as [string, unknown]
      }
      return [key, operation] as [string, unknown]
    })
    const revivedPool = new MemoryMediaPool()
    revivedPool.versions.set('agent_team', agentTeamDomainSpec.version)
    revivedPool.media.set('agent_team', { tables: new Map([['operations', new Map(records)]]), global: null })
    const revivedTable = (await openTestTable({ pool: revivedPool })).table
    const revived = new AgentTeamLedger(revivedTable, { rulesVersion: 2 })
    expect(() => revived.validate()).not.toThrow()
    expect(revived.getTask(started.task.taskRef)).toMatchObject({ status: 'todo', accountable: team.reviewer.memberId })
    // The reviewer keeps only its owner-grant marker; neither stripped shape
    // leaves a Task row behind.
    const reviewerInbox = revived.inbox(team.reviewer.actor, { workspaceId: alpha })
    expect(reviewerInbox.items.find(row => row.thread.threadRef === started.task.threadRef)).toBeUndefined()
    expect(reviewerInbox.totalUnreadCount).toBe(1)
  })

  it('pages the finished column per Project and honours an explicit finishedLimit', async () => {
    const team = await seed()
    // Seven resolved Tasks: the board must not hand the Client all of them at once.
    for (let index = 0; index < 7; index += 1) {
      const started = await startTask(team, team.owner.actor, team.owner.memberId)
      const claimed = await claim(team, started.task, team.owner.actor, 'done')
      expect(claimed.task.status).toBe('in_review')
      const read = await readTask(team, started.task, team.reviewer.actor)
      const accepted = await team.ledger.changeTask({ requestId: requestId(`accept-${index}`), actor: team.reviewer.actor, workspaceId: alpha,
        taskRef: started.task.taskRef, action: 'accept', baseRevision: read.thread.revision })
      expect(accepted.value.kind).toBe('committed')
    }
    const board = team.ledger.taskBoard(human, { workspaceId: alpha, projectRef: team.projectRef })
    expect(board.finished).toHaveLength(TASK_BOARD_FINISHED_PER_PROJECT)
    // The page is the newest slice, not the first seven the loop produced.
    const newestFirst = [...board.finished].sort((left, right) => right.lastActivitySequence - left.lastActivitySequence)
    expect(board.finished.map(item => item.task.taskRef)).toEqual(newestFirst.map(item => item.task.taskRef))
    // Seven resolved Tasks behind a page of five: the Host says it cut the column,
    // which is what lets the Client offer the expand control at all.
    expect(board.finishedTruncated).toBe(true)
    // Expanding asks for a deeper page; the Host answers with the whole set and
    // stops claiming it cut anything.
    const expanded = team.ledger.taskBoard(human, { workspaceId: alpha, projectRef: team.projectRef, finishedLimit: 100 })
    expect(expanded.finished).toHaveLength(7)
    expect(expanded.finishedTruncated).toBe(false)
    // A page that is cut still reports the cut, whatever its size.
    const narrow = team.ledger.taskBoard(human, { workspaceId: alpha, projectRef: team.projectRef, finishedLimit: 2 })
    expect(narrow.finished).toHaveLength(2)
    expect(narrow.finishedTruncated).toBe(true)
    // A page that exactly matches what exists is full without being cut: the
    // distinction the Client cannot make from row counts alone.
    const exact = team.ledger.taskBoard(human, { workspaceId: alpha, projectRef: team.projectRef, finishedLimit: 7 })
    expect(exact.finished).toHaveLength(7)
    expect(exact.finishedTruncated).toBe(false)
    // Out-of-range pages are refused rather than silently clamped, so a Client
    // bug surfaces instead of quietly showing less than it asked for.
    for (const finishedLimit of [0, -1, 101, 2.5]) {
      expect(() => team.ledger.taskBoard(human, { workspaceId: alpha, projectRef: team.projectRef, finishedLimit }))
        .toThrow(/finished limit must be an integer between 1 and 100/)
    }
  })

  it('refuses source Threads from another Project', async () => {
    const team = await seed()
    const otherRef = (await team.ledger.createProject({ requestId: requestId('other'), actor: human, workspaceId: alpha,
      name: 'elsewhere', description: '', memberIds: [] })).value.project.projectRef
    const foreign = await team.ledger.startThread({ requestId: requestId('foreign'), actor: human, workspaceId: alpha,
      projectRef: otherRef, kind: 'discussion', body: 'Another Project discussion' })
    if (foreign.value.kind !== 'committed') throw new Error('discussion did not commit')
    await expect(team.ledger.startThread({ requestId: requestId('cross-source'), actor: team.owner.actor, workspaceId: alpha,
      projectRef: team.projectRef, kind: 'task', body: 'Cross-source', sourceThreadRefs: [foreign.value.thread.threadRef] })).rejects.toThrow(/must be a discussion/)
  })
})
