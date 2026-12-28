import { describe, expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { openTestLedger } from './helpers/ledger-harness.ts'
import { AGENT_TEAM_HUMAN_MEMBER_ID, AGENT_TEAM_RULES_VERSION, AgentTeamLedger, agentTeamHumanActor } from '../src/ledger.ts'
import { ScriptedAdapter, realHarness, requestId as harnessRequestId, textResponse } from './helpers/member-harness.ts'
import type { AgentTeamAgentMember, AgentTeamHumanActor, AgentTeamMemberActor, AgentTeamMemberId, AgentTeamProjectRef, AgentTeamRequestId, AgentTeamTask } from '../src/types.ts'

const alpha = WorkspaceId('workspace:alpha')
const human = agentTeamHumanActor()
let counter = 0
const requestId = (label: string) => `test:transfer-v3:${label}:${++counter}` as AgentTeamRequestId

/**
 * A ledger at the rules version under test, plus the one helper each case needs: a Member enrolled with
 * or without a Project membership and with or without an owner grant.
 */
async function seed(options?: { rulesVersion?: number; validateLedger?: boolean }) {
  const opened = await openTestLedger({
    ledgerOptions: { rulesVersion: options?.rulesVersion ?? AGENT_TEAM_RULES_VERSION },
    initialize: true,
    ...(options?.validateLedger !== undefined ? { validateLedger: options.validateLedger } : {}),
  })
  const { pool, table } = opened
  let { ledger } = opened
  const projectRef = (await ledger.createProject({ requestId: requestId('project'), actor: human, workspaceId: alpha, name: 'delivery', description: '', memberIds: [] })).value.project.projectRef
  const add = async (name: string, options2: { owner?: boolean; projectRefs?: readonly AgentTeamProjectRef[] } = {}) => {
    const memberId = `member:${name}` as AgentTeamMemberId
    const member: AgentTeamAgentMember = { memberId, sessionId: SessionId(`session:${name}`), workspaceId: alpha, handle: name,
      description: '', presetId: 'team-member', model: { provider: 'mock', model: 'mock' }, privateMemoryPath: `/tmp/${name}`, state: 'enabled' }
    await ledger.addMember({ requestId: requestId(`add-${name}`), actor: human, member, handle: name, description: '', presetId: 'team-member',
      workspaceId: alpha, projectRefs: [...(options2.projectRefs ?? [projectRef])], model: { provider: 'mock', model: 'mock' }})
    if (options2.owner === true) {
      await ledger.addProjectOwner({ requestId: requestId(`own-${name}`), actor: human, workspaceId: alpha, projectRef, memberId })
    }
    return { memberId, actor: { kind: 'member', memberId, handle: name } as AgentTeamMemberActor }
  }
  // A build that implements version 3 opens a version-2 ledger and adopts version 3 in place; from here on
  // both reads and writes go through that instance, exactly as the Host's own ledger would.
  const reopen = async (): Promise<void> => {
    ledger = new AgentTeamLedger(table)
    await ledger.initialize()
  }
  return { pool, table, projectRef, add, reopen, get ledger() { return ledger } }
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
async function handOver(team: Seeded, task: AgentTeamTask, actor: AgentTeamMemberActor | typeof human, target: AgentTeamMemberId) {
  const read = await readTask(team, task, actor)
  return (await team.ledger.transferTask({ requestId: requestId('transfer'), actor, workspaceId: alpha,
    taskRef: task.taskRef, target, baseRevision: read.thread.revision })).value
}

describe('Task responsibility under rules version 3', () => {
  it('keeps the next action across reads and replay, distinct from review permission and ownership', async () => {
    const team = await seed()
    const lead = await team.add('lead', { owner: true })
    const peer = await team.add('peer', { owner: true })
    const worker = await team.add('worker')
    const { task } = await startTask(team, human, lead.memberId)
    const pending = (actor: AgentTeamMemberActor | typeof human) =>
      team.ledger.taskBoard(actor, { workspaceId: alpha, pending: true }).open
    expect(pending(lead.actor)[0]?.nextAction).toBe('organize')
    expect(pending(human)).toHaveLength(0)
    const active = await claim(team, task, worker.actor)
    expect(pending(worker.actor)[0]?.nextAction).toBe('execute')
    expect(pending(lead.actor)).toHaveLength(0)
    const read = await readTask(team, task, worker.actor)
    await team.ledger.changeClaim({ requestId: requestId('done'), actor: worker.actor, workspaceId: alpha,
      taskRef: task.taskRef, baseRevision: read.thread.revision, action: 'done', claimRef: active.claim.claimRef })
    expect((await readTask(team, task, lead.actor)).responsibility).toMatchObject({ nextAction: 'accept', canAccept: true })
    await team.reopen()
    const card = () => team.ledger.mainStreamHistory(human, { workspaceId: alpha, projectRef: task.projectRef }).entries
      .find(entry => entry.kind === 'thread-card' && entry.card.task?.taskRef === task.taskRef)
    expect(card()).toMatchObject({ card: { task: { reviewRecipient: { memberId: lead.memberId } } } })
    expect(pending(lead.actor)[0]).toMatchObject({ nextAction: 'accept', canAccept: true, reviewRecipient: { memberId: lead.memberId } })
    for (const actor of [peer.actor, human]) {
      expect(pending(actor)).toHaveLength(0)
      expect((await readTask(team, task, actor)).responsibility)
        .toEqual({ canAccept: true, reviewRecipient: expect.objectContaining({ memberId: lead.memberId }) })
      expect(team.ledger.taskBoard(actor, { workspaceId: alpha }).open[0])
        .toMatchObject({ canAccept: true, needsAcceptance: false, reviewRecipient: { memberId: lead.memberId } })
    }
    await handOver(team, task, lead.actor, worker.memberId)
    expect(pending(lead.actor)).toHaveLength(0)
    expect(pending(worker.actor)).toHaveLength(0)
    expect(card()).toMatchObject({ card: { task: { reviewRecipient: { memberId: human.memberId } } } })
    expect(pending(human)[0]).toMatchObject({ nextAction: 'accept', reviewRecipient: { memberId: human.memberId } })
    expect(team.ledger.taskBoard(worker.actor, { workspaceId: alpha, mine: true }).open[0]).toMatchObject({ canAccept: false })
  })

  it('keeps the final Human check on the original request and personal board after a handoff and reread', async () => {
    const team = await seed()
    const lead = await team.add('lead', { owner: true })
    const author = await team.add('author')
    const base = { workspaceId: alpha, projectRef: team.projectRef }
    await team.ledger.postMainMessage({ ...base, actor: human, requestId: requestId('main'), body: 'I will verify the live view.' })
    const post = team.ledger.mainStreamHistory(human, base).entries.find(entry => entry.kind === 'message')
    if (!post) throw new Error('missing original request')
    const started = (await team.ledger.startThread({ ...base, actor: lead.actor, kind: 'task', body: 'Adjust spacing',
      requestId: requestId('linked'), sourceMainRefs: [post.message.messageRef] })).value
    if (started.kind !== 'committed' || !started.task) throw new Error('missing linked Task')
    const { task } = started
    await claim(team, task, author.actor, 'done')
    const pending = () => team.ledger.taskBoard(human, { ...base, pending: true }).open
    expect(pending()).toHaveLength(0)
    expect((await handOver(team, task, lead.actor, human.memberId)).kind).toBe('committed')
    await readTask(team, task, human)
    await team.reopen()
    expect(pending()).toMatchObject([{ nextAction: 'accept', task: { taskRef: task.taskRef, status: 'in_review' } }])
    const source = () => team.ledger.mainStreamHistory(human, base).entries.find(row => row.sequence === post.sequence)
    expect(source()?.taskCards).toMatchObject([{ card: { task: { taskRef: task.taskRef, reviewRecipient: { memberId: human.memberId } } } }])
    const read = await readTask(team, task, human)
    await team.ledger.changeTask({ actor: human, workspaceId: alpha, requestId: requestId('sign-off'),
      action: 'accept', taskRef: task.taskRef, baseRevision: read.thread.revision })
    expect(pending()).toHaveLength(0)
    expect(source()?.taskCards).toMatchObject([{ card: { task: { taskRef: task.taskRef, resolution: 'accepted' } } }])
  })

  it('refreshes the original discussion and Project when review moves off a suspended Member and back', async () => {
    const team = await seed()
    const reviewer = await team.add('reviewer', { owner: true })
    const executor = await team.add('executor')
    const base = { actor: human, workspaceId: alpha, projectRef: team.projectRef }
    const source = (await team.ledger.startThread({ ...base, requestId: requestId('source'), kind: 'discussion', body: 'Plan' })).value
    if (source.kind !== 'committed') throw new Error('Missing discussion')
    const threadRef = source.thread.threadRef
    const started = (await team.ledger.startThread({ ...base, requestId: requestId('work'), kind: 'task',
      accountable: reviewer.memberId, sourceThreadRefs: [threadRef], body: 'Ship it' })).value
    if (started.kind !== 'committed' || !started.task) throw new Error('Missing Task')
    await claim(team, started.task, executor.actor, 'done')
    const original = () => team.ledger.threadHistory(human, { workspaceId: alpha, threadRef })
    const check = (memberId: AgentTeamMemberId) => {
      expect(original().thread.revision).toBe(source.thread.revision)
      expect(original().taskCards?.[0]?.card.task.reviewRecipient?.memberId).toBe(memberId)
      const history = team.ledger.threadHistory(human, { workspaceId: alpha, threadRef: started.thread.threadRef })
      expect(history.responsibility?.reviewRecipient?.memberId).toBe(memberId)
      expect(history.responsibility?.nextAction).toBe(memberId === human.memberId ? 'accept' : undefined)
      const scopes = team.ledger.changeScopesOf([...team.table.entries()].at(-1)![1])
      expect(scopes).toContainEqual({ kind: 'project', projectRef: team.projectRef })
      expect(scopes).toContainEqual({ kind: 'thread', threadRef })
    }
    await team.ledger.suspendMember({ requestId: requestId('suspend'), actor: human, memberId: reviewer.memberId })
    check(human.memberId)
    await team.ledger.resumeMember({ requestId: requestId('resume'), actor: human, memberId: reviewer.memberId })
    check(reviewer.memberId)
  })

  it('invalidates the Task, Project, and linked source discussion when archiving an accountable Member without active Claims', async () => {
    const team = await seed()
    const lead = await team.add('lead', { owner: true })
    const base = { actor: human, workspaceId: alpha, projectRef: team.projectRef }
    const source = (await team.ledger.startThread({ ...base, requestId: requestId('src-arch'), kind: 'discussion', body: 'Backlog' })).value
    if (source.kind !== 'committed') throw new Error('Missing discussion')
    const started = (await team.ledger.startThread({ ...base, requestId: requestId('task-arch'), kind: 'task',
      accountable: lead.memberId, sourceThreadRefs: [source.thread.threadRef], body: 'Triage release' })).value
    if (started.kind !== 'committed' || !started.task) throw new Error('Missing Task')

    await team.ledger.archiveMember({ requestId: requestId('arch-lead'), actor: human, memberId: lead.memberId })
    const archiveOp = [...team.table.entries()].at(-1)![1]
    const scopes = team.ledger.changeScopesOf(archiveOp)
    expect(scopes).toContainEqual({ kind: 'project', projectRef: team.projectRef })
    expect(scopes).toContainEqual({ kind: 'thread', threadRef: started.thread.threadRef })
    expect(scopes).toContainEqual({ kind: 'thread', threadRef: source.thread.threadRef })
  })

  it('advances projectionSequence when rules version 12 repairs a stranded in_progress Task', async () => {
    const team = await seed({ rulesVersion: 10, validateLedger: false })
    const solo = await team.add('solo', { owner: true })
    const started = await startTask(team, human, solo.memberId)
    await claim(team, started.task, solo.actor)
    await team.ledger.archiveMember({ requestId: requestId('v10-arch'), actor: human, memberId: solo.memberId })
    const beforeUpgrade = team.ledger.projectionSequence()
    expect(team.ledger.getTask(started.task.taskRef)?.status).toBe('in_progress')

    await team.reopen()
    expect(team.ledger.getTask(started.task.taskRef)?.status).toBe('todo')
    expect(team.ledger.projectionSequence()).toBeGreaterThan(beforeUpgrade)
  })

  it('hands a Task to a plain Project member, follows it there, and replays the move from cold', async () => {
    const team = await seed()
    expect(team.ledger.status().rulesVersion).toBe(AGENT_TEAM_RULES_VERSION)
    const reviewer = await team.add('reviewer')
    const executor = await team.add('executor')
    const started = await startTask(team, human)
    const working = await claim(team, started.task, executor.actor)
    const moved = await handOver(team, started.task, human, reviewer.memberId)
    if (moved.kind !== 'committed') throw new Error(`transfer did not commit, received ${moved.kind}`)
    expect(moved.task.accountable).toBe(reviewer.memberId)
    // Responsibility moved; the work did not: the executor still owns the one Claim on the Task.
    expect(team.ledger.getClaim(working.claim.claimRef)).toMatchObject({ owner: executor.memberId, state: 'active' })
    expect(team.ledger.getTask(started.task.taskRef)?.accountable).toBe(reviewer.memberId)
    // The new accountable takes part in the conversation from here, and the Host woke it directly.
    expect(team.ledger.attentionStatus(reviewer.actor, { workspaceId: alpha, taskRef: started.task.taskRef }).attention).toBeDefined()
    expect(team.ledger.memberInbox(reviewer.actor, {}).items[0]).toMatchObject({ directCount: 1 })
    expect(() => new AgentTeamLedger(team.table).validate()).not.toThrow()
  })

  it('accepts a Workspace Member with no Project history, and refuses a Member no longer enabled', async () => {
    const team = await seed()
    const outsider = await team.add('outsider', { projectRefs: [] })
    const retired = await team.add('retired')
    await team.ledger.archiveMember({ requestId: requestId('archive-retired'), actor: human, memberId: retired.memberId })
    const started = await startTask(team, human)
    // Version 9: the Project keeps no membership, so the enabled Workspace
    // participant is a legal target even without any Project history.
    const moved = await handOver(team, started.task, human, outsider.memberId)
    expect(moved.kind === 'committed' && moved.task.accountable).toBe(outsider.memberId)
    await expect(handOver(team, started.task, human, retired.memberId)).rejects.toThrow(/accountable_target_invalid/)
    expect(team.ledger.getTask(started.task.taskRef)?.accountable).toBe(outsider.memberId)
  })

  it('lets the transferred accountable verify the Task, and still bars it once it ever held a Claim', async () => {
    const team = await seed()
    const reviewer = await team.add('reviewer')
    const executor = await team.add('executor')
    const started = await startTask(team, human)
    const finished = await claim(team, started.task, executor.actor, 'done')
    expect(finished.task.status).toBe('in_review')
    const moved = await handOver(team, started.task, human, reviewer.memberId)
    if (moved.kind !== 'committed') throw new Error('transfer did not commit')
    // The board tells the new accountable that the review is now its own.
    expect(team.ledger.taskBoard(reviewer.actor, { workspaceId: alpha }).open[0])
      .toMatchObject({ relation: 'accountable', needsAcceptance: true })
    const read = await readTask(team, moved.task, reviewer.actor)
    const accepted = await team.ledger.changeTask({ requestId: requestId('accept'), actor: reviewer.actor, workspaceId: alpha,
      taskRef: moved.task.taskRef, action: 'accept', baseRevision: read.thread.revision })
    expect(accepted.value.kind === 'committed' && accepted.value.task.status).toBe('done')
    expect(() => new AgentTeamLedger(team.table).validate()).not.toThrow()

    // The same shape, one Claim later: a reviewer that worked on the Task cannot verify it.
    const second = await startTask(team, human)
    const worked = await claim(team, second.task, reviewer.actor, 'released')
    void worked
    const secondFinished = await claim(team, second.task, executor.actor, 'done')
    const secondMoved = await handOver(team, second.task, human, reviewer.memberId)
    if (secondMoved.kind !== 'committed') throw new Error('second transfer did not commit')
    expect(secondFinished.task.status).toBe('in_review')
    const secondRead = await readTask(team, secondMoved.task, reviewer.actor)
    await expect(team.ledger.changeTask({ requestId: requestId('accept-after-claim'), actor: reviewer.actor, workspaceId: alpha,
      taskRef: secondMoved.task.taskRef, action: 'accept', baseRevision: secondRead.thread.revision })).rejects.toThrow(/self_acceptance_forbidden/)
  })

  it('keeps acceptance away from a Project member who is neither an owner nor the accountable', async () => {
    const team = await seed()
    const reviewer = await team.add('reviewer')
    const bystander = await team.add('bystander')
    const executor = await team.add('executor')
    const started = await startTask(team, human)
    await claim(team, started.task, executor.actor, 'done')
    const moved = await handOver(team, started.task, human, reviewer.memberId)
    if (moved.kind !== 'committed') throw new Error('transfer did not commit')
    const read = await readTask(team, moved.task, bystander.actor)
    await expect(team.ledger.changeTask({ requestId: requestId('stray-accept'), actor: bystander.actor, workspaceId: alpha,
      taskRef: moved.task.taskRef, action: 'accept', baseRevision: read.thread.revision })).rejects.toThrow(/project_owner_required/)
  })

  it('keeps a Task with a former owner who still takes part, where version 2 took it back', async () => {
    const team = await seed()
    const member = await team.add('member', { owner: true })
    const heir = await team.add('heir')
    const kept = await startTask(team, human, member.memberId)
    await team.ledger.removeProjectOwner({ requestId: requestId('drop-grant'), actor: human, workspaceId: alpha, projectRef: team.projectRef, memberId: member.memberId })
    // Being made accountable named and followed this Member, so the Project participation outlives the
    // grant: the Task stays where it is, and the former owner still drives it to acceptance.
    expect(team.ledger.getTask(kept.task.taskRef)?.accountable).toBe(member.memberId)
    expect(team.ledger.taskBoard(member.actor, { workspaceId: alpha }).open[0]).toMatchObject({ relation: 'accountable' })
    // Handing it on is still the accountable's move once the grant is gone, and the heir can then close it.
    const moved = await handOver(team, kept.task, member.actor, heir.memberId)
    expect(moved.kind === 'committed' && moved.task.accountable).toBe(heir.memberId)
    const heirRead = await readTask(team, kept.task, heir.actor)
    const closed = await team.ledger.changeTask({ requestId: requestId('close-kept'), actor: heir.actor, workspaceId: alpha,
      taskRef: kept.task.taskRef, action: 'close', baseRevision: heirRead.thread.revision })
    expect(closed.value.kind).toBe('committed')
    expect(() => new AgentTeamLedger(team.table).validate()).not.toThrow()
  })

  it('keeps a former owner its Task while the removal leaves it in the Project, and returns it once participation ends', async () => {
    const team = await seed()
    // The Member joins the Workspace only, so the owner grant is its one tie to the Project until the Task
    // names it. Version 2 answered this removal with a sweep over owner grants and put the Task back on the
    // Human; version 3 asks what participation the Member has left instead.
    const member = await team.add('member', { owner: true, projectRefs: [] })
    const kept = await startTask(team, human, member.memberId)
    await team.ledger.removeProjectOwner({ requestId: requestId('drop-grant'), actor: human, workspaceId: alpha, projectRef: team.projectRef, memberId: member.memberId })
    // The removal itself records the Member as named in the Project — version 2's membership rule — so the
    // Task stays, and the Member keeps driving it.
    expect(team.ledger.getTask(kept.task.taskRef)?.accountable).toBe(member.memberId)
    expect(team.ledger.taskBoard(member.actor, { workspaceId: alpha }).open[0]).toMatchObject({ relation: 'accountable' })
    // Participation is what the retention hangs on: taking the Member out of the Workspace leaves no Project
    // tie at all, and only then does responsibility go back to the Human.
    await team.ledger.removeMember({ requestId: requestId('leave'), actor: human, memberId: member.memberId })
    expect(team.ledger.getTask(kept.task.taskRef)?.accountable).toBe(AGENT_TEAM_HUMAN_MEMBER_ID)
    expect(() => new AgentTeamLedger(team.table).validate()).not.toThrow()
  })

  it('returns every Task in the scope when the Project archives, including one handed to a plain member', async () => {
    const team = await seed()
    const reviewer = await team.add('reviewer')
    const started = await startTask(team, human)
    const moved = await handOver(team, started.task, human, reviewer.memberId)
    if (moved.kind !== 'committed') throw new Error('transfer did not commit')
    const archived = await team.ledger.archiveProject({ requestId: requestId('archive'), actor: human, workspaceId: alpha, projectRef: team.projectRef })
    expect(archived.value.project.state).toBe('archived')
    // Nothing is left to hand the Task to, so it returns to the Human — an owner-grant sweep would have
    // missed a Task whose accountable never owned the Project.
    expect(team.ledger.getTask(started.task.taskRef)?.accountable).toBe(AGENT_TEAM_HUMAN_MEMBER_ID)
    expect(() => new AgentTeamLedger(team.table).validate()).not.toThrow()
  })

  it('puts the last executor’s Task back on the Human board when that executor also held responsibility', async () => {
    const team = await seed()
    const lead = await team.add('lead', { owner: true })
    const { task } = await startTask(team, lead.actor)
    await claim(team, task, lead.actor)
    await team.ledger.archiveMember({ requestId: requestId('archive'), actor: human, memberId: lead.memberId })
    await readTask(team, task, human)
    for (const ledger of [team.ledger, new AgentTeamLedger(team.table)]) {
      const history = ledger.threadHistory(human, { workspaceId: alpha, taskRef: task.taskRef })
      expect(history.claims).toMatchObject([{ state: 'released' }])
      expect(history.task).toMatchObject({ accountable: human.memberId, status: 'todo' })
      expect(ledger.taskBoard(human, { workspaceId: alpha, pending: true }).open)
        .toMatchObject([{ task: { taskRef: task.taskRef }, nextAction: 'organize' }])
    }
  })

  it('previews only the open Tasks returning to the Human even when a second owner remains', async () => {
    const team = await seed()
    const lead = await team.add('lead', { owner: true })
    const peer = await team.add('peer', { owner: true })
    const assigned = await startTask(team, lead.actor)
    const other = await startTask(team, peer.actor)
    await claim(team, other.task, lead.actor)
    const finished = await startTask(team, lead.actor)
    await team.ledger.changeTask({ actor: human, workspaceId: alpha, requestId: requestId('accept'),
      taskRef: finished.task.taskRef, action: 'accept', baseRevision: finished.thread.revision })
    const preview = team.ledger.memberImpact(lead.memberId)
    expect(preview.projects).toMatchObject([{ projectRef: team.projectRef, lastOwner: false, returningTaskNumbers: [1] }])
    expect(team.ledger.getTask(assigned.task.taskRef)?.accountable).toBe(lead.memberId)
    await team.ledger.archiveMember({ requestId: requestId('archive'), actor: human, memberId: lead.memberId })
    expect(team.ledger.taskBoard(human, { workspaceId: alpha, mine: true }).open.map(row => row.taskNumber)).toEqual([1])
    expect(team.ledger.taskBoard(peer.actor, { workspaceId: alpha, pending: true }).open)
      .toMatchObject([{ taskNumber: 2, nextAction: 'organize' }])
  })

  it.each([10, 11])('restores work and review owed after a version %i departure without rewriting its later transfers', async rulesVersion => {
    const team = await seed({ rulesVersion, validateLedger: false })
    const lead = await team.add('lead', { owner: true })
    const peer = await team.add('peer')
    const unfinished = (await startTask(team, lead.actor)).task
    const delivered = (await startTask(team, lead.actor)).task
    await claim(team, unfinished, lead.actor)
    await claim(team, delivered, lead.actor)
    await claim(team, delivered, peer.actor, 'done')
    await team.ledger.archiveMember({ requestId: requestId('archive'), actor: human, memberId: lead.memberId })
    await handOver(team, unfinished, human, peer.memberId)
    expect(team.ledger.getTask(unfinished.taskRef)?.status).toBe('in_progress')
    expect(team.ledger.getTask(delivered.taskRef)?.status).toBe('in_progress')
    team.ledger.validate()
    await team.reopen()
    for (const ledger of [team.ledger, new AgentTeamLedger(team.table)]) {
      ledger.validate()
      expect(ledger.taskBoard(peer.actor, { workspaceId: alpha, pending: true }).open)
        .toMatchObject([{ task: { taskRef: unfinished.taskRef, status: 'todo' }, nextAction: 'organize' }])
      expect(ledger.taskBoard(human, { workspaceId: alpha, pending: true }).open)
        .toMatchObject([{ task: { taskRef: delivered.taskRef, status: 'in_review' }, nextAction: 'accept' }])
    }
  })

  it('returns a handed-over Task when its accountable leaves the Workspace', async () => {
    const team = await seed()
    const reviewer = await team.add('reviewer')
    const started = await startTask(team, human)
    const moved = await handOver(team, started.task, human, reviewer.memberId)
    if (moved.kind !== 'committed') throw new Error('transfer did not commit')
    await team.ledger.removeMember({ requestId: requestId('remove-reviewer'), actor: human, memberId: reviewer.memberId })
    expect(team.ledger.getTask(started.task.taskRef)?.accountable).toBe(AGENT_TEAM_HUMAN_MEMBER_ID)
    expect(() => new AgentTeamLedger(team.table).validate()).not.toThrow()
  })

  it('sends the review reminder to the transferred accountable instead of the Human', async () => {
    const team = await seed()
    const reviewer = await team.add('reviewer')
    const executor = await team.add('executor')
    const started = await startTask(team, human)
    await claim(team, started.task, executor.actor, 'done')
    const moved = await handOver(team, started.task, human, reviewer.memberId)
    if (moved.kind !== 'committed') throw new Error('transfer did not commit')
    // The handover row itself counts as unread responsibility, which suppresses the reminder; the
    // accountable reads it, and from then on the review backlog is its own to answer.
    await readTask(team, moved.task, reviewer.actor)
    const idle = 31 * 60 * 1000
    const candidates = team.ledger.planReminders(Date.parse(moved.receipt.occurredAt) + idle, () => idle, moved.task.taskRef)
    expect(candidates).toEqual([expect.objectContaining({ kind: 'review-backlog', recipient: reviewer.memberId })])
  })

  it('replays version-2 records under version-2 rules after the ledger adopts version 3', async () => {
    const team = await seed({ rulesVersion: 2, validateLedger: false })
    const former = await team.add('former', { owner: true })
    const kept = await startTask(team, human, former.memberId)
    // Version 2 returns every open Task when an owner loses the grant, whether or not it still takes part.
    await team.ledger.removeProjectOwner({ requestId: requestId('v2-drop-grant'), actor: human, workspaceId: alpha, projectRef: team.projectRef, memberId: former.memberId })
    expect(team.ledger.getTask(kept.task.taskRef)?.accountable).toBe(AGENT_TEAM_HUMAN_MEMBER_ID)
    expect(team.ledger.status().rulesVersion).toBe(2)

    // A version-3 build opens the same ledger, adopts version 3, and keeps the older segment as written.
    await team.reopen()
    expect(team.ledger.status().rulesVersion).toBe(AGENT_TEAM_RULES_VERSION)
    const reviewer = await team.add('reviewer')
    const second = await startTask(team, human)
    const moved = await handOver(team, second.task, human, reviewer.memberId)
    expect(moved.kind === 'committed' && moved.task.accountable).toBe(reviewer.memberId)
    // Cold replay reads both segments: the version-2 return stays legal although the Member still takes
    // part, and the version-3 handover stays legal although the target owns nothing.
    expect(() => new AgentTeamLedger(team.table).validate()).not.toThrow()
  })

  it('a version-2 ledger still refuses the version-3 widenings', async () => {
    const team = await seed({ rulesVersion: 2 })
    const member = await team.add('member')
    const started = await startTask(team, human)
    await expect(handOver(team, started.task, human, member.memberId)).rejects.toThrow(/accountable_target_invalid/)
    expect(team.ledger.getTask(started.task.taskRef)?.accountable).toBe(AGENT_TEAM_HUMAN_MEMBER_ID)
  })
})

describe('The handover prompt under rules version 3', () => {
  it('wakes the new accountable with what the Task now asks of it', async () => {
    const adapter = new ScriptedAdapter()
    const { ctx, workspaceId } = await realHarness(adapter)
    const project = await ctx.agentTeam.createProject({ requestId: harnessRequestId('handover-project'), workspaceId, name: 'Packaging', description: 'Release work' })
    const projectRef = project.project.projectRef
    const reviewer = await ctx.agentTeam.addMember({ requestId: harnessRequestId('handover-reviewer'), workspaceId,
      handle: 'reviewer', description: 'Verifies releases', presetId: 'team-member', projectRefs: [projectRef], model: { provider: 'mock', model: 'mock' }})
    const finished = await ctx.agentTeam.startThread({ kind: 'task', requestId: harnessRequestId('handover-task'), workspaceId, projectRef, body: 'Cut the release' })
    if (finished.kind !== 'committed' || finished.task === undefined) throw new Error('Task did not commit')
    const humanRead = await ctx.agentTeam.readThread({ requestId: harnessRequestId('handover-read'), workspaceId, taskRef: finished.task.taskRef })
    const moved = await ctx.agentTeam.transferTask({ requestId: harnessRequestId('handover-transfer'), workspaceId,
      taskRef: finished.task.taskRef, target: reviewer.status.member.memberId, baseRevision: humanRead.thread.revision })
    expect(moved).toMatchObject({ kind: 'committed', task: { accountable: reviewer.status.member.memberId } })
    const ledger = ctx.agentTeam['ledger']!
    const agent = ctx.agents.get(reviewer.status.member.sessionId)!
    const notice = ctx.agentTeam['notificationText'](agent, ledger.notificationFacts(reviewer.status.member.memberId), reviewer.status.member.memberId)
    // The handover is the one Task change that hands somebody work it did not choose, so the wake says what
    // the Task now asks of it — and which way verification goes when the new accountable worked on it.
    expect(notice.text).toContain(`You are the accountable for Task ${finished.task.taskRef} now`)
    expect(notice.text).toContain('accept it when the work stands')
    expect(notice.text).toContain('another Project owner or the Human verifies it')
    adapter.enqueue(textResponse('Reviewing the Task I now own.'))
    await agent.whenIdle()
    expect(JSON.stringify(adapter.requests[0]!.messages)).toContain('You are the accountable for Task')
  })
})
