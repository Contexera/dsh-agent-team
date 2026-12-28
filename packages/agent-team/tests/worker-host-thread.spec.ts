/**
 * A delegation observed through the whole Host: the tool's own request shape,
 * the target it is bound through, the Thread facts it lands as, and the wake its
 * initiator receives.
 *
 * The Harness subagent service is faked because a real engine process is not
 * what these cases are about: they press on the binding, the durable record, and
 * the destination a result follows, across two runs that end in either order and
 * across a Host that is replaced while one is still running.
 */

import { describe, expect, it, vi } from 'vitest'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { SubagentResult } from '@deepseek-ai/dsh-subagent'
import type { UserMessage } from '@deepseek-ai/dsh-llm'
import type AgentTeam from '../src/index.ts'
import type { AgentTeamTaskRef, AgentTeamThreadRef } from '../src/types.ts'
import { MemoryMediaPool } from './helpers/memory-backend.ts'
import { alpha, beta, requestId } from './helpers/host-harness.ts'
import {
  addWorkerMember as addMember,
  bootWorkerHost as boot,
  createWorkerProject as createProject,
  startWorkerThread as startThread,
  type BootedWorkerHost as BootedHost,
} from './helpers/worker-engines-fixture.ts'

const settle = (host: BootedHost, childId: string, result: SubagentResult): void => {
  const pending = host.engines.pending.get(childId)
  if (pending === undefined) throw new Error(`no Worker '${childId}' is open`)
  pending.resolve(result)
}

const workerWakes = (wakes: readonly UserMessage[]): string => wakes.map(message => JSON.stringify(message.content)).join('\n')

/** Wait until the ledger holds the ending this run recorded, not just the live view. */
async function waitRecorded(host: BootedHost, workerRef: string): Promise<void> {
  await vi.waitFor(() => {
    expect(host.host['ledger']!.workerRunState(workerRef as never)).not.toBe('running')
  })
}

describe('a delegation through the whole Host', () => {
  it('returns two concurrent runs to their own Threads in the order they end', async () => {
    const host = await boot(new MemoryMediaPool())
    const projectRef = await createProject(host)
    const owner = await addMember(host, projectRef, { owner: true, handle: 'owner' })
    const first = await startThread(host, projectRef, 'discussion')
    const second = await startThread(host, projectRef, 'task')

    const runA = await host.host.workerStartForAgent(owner.agent, { requestId: requestId('run-a'),
      threadRef: first.threadRef, task: 'work out why the nightly run fails', cwd: process.cwd() })
    const runB = await host.host.workerStartForAgent(owner.agent, { requestId: requestId('run-b'),
      taskRef: second.taskRef!, task: 'fix the nightly run', cwd: process.cwd() })
    expect(runA.threadRef).toBe(first.threadRef)
    expect(runB.threadRef).toBe(second.threadRef)
    expect(runB.taskRef).toBe(second.taskRef)
    // A Thread is not the reason a run reports: the second one ends first.
    settle(host, 'session:worker-2', { output: [], stopReason: 'error', diagnostic: 'the engine exited before answering' })
    settle(host, 'session:worker-1', { output: [{ type: 'text', text: 'step 3 writes the wrong date' }], stopReason: 'completed' })
    await waitRecorded(host, runB.workerRef)
    await waitRecorded(host, runA.workerRef)

    const readFirst = await host.host.readThread({ requestId: requestId('read-a'), workspaceId: alpha, threadRef: first.threadRef })
    const readSecond = await host.host.readThread({ requestId: requestId('read-b'), workspaceId: alpha,
      taskRef: second.taskRef! })
    const activities = (read: Awaited<ReturnType<AgentTeam['readThread']>>) => read.facts
      .flatMap(entry => entry.fact.kind === 'activity' ? [entry.fact.activity] : [])
      .filter(activity => activity.kind === 'worker_started' || activity.kind === 'worker_settled')
    expect(activities(readFirst).map(activity => `${activity.workerRef}:${activity.kind}`))
      .toEqual([`${runA.workerRef}:worker_started`, `${runA.workerRef}:worker_settled`])
    expect(activities(readSecond).map(activity => `${activity.workerRef}:${activity.kind}`))
      .toEqual([`${runB.workerRef}:worker_started`, `${runB.workerRef}:worker_settled`])
    expect(readFirst.workerStates).toEqual([{ workerRef: runA.workerRef, state: 'completed', unconfirmed: false }])
    expect(readSecond.workerStates).toEqual([{ workerRef: runB.workerRef, state: 'failed', unconfirmed: false }])

    // The answer is the initiator's, and the Thread that holds the fact does not hold it.
    expect(JSON.stringify(readFirst)).not.toContain('step 3 writes the wrong date')
    expect(workerWakes(owner.wakes)).toContain('step 3 writes the wrong date')
    expect(workerWakes(owner.wakes)).toContain('the engine exited before answering')
  })

  it('wakes the initiator once per ending and tells nobody else', async () => {
    const host = await boot(new MemoryMediaPool())
    const projectRef = await createProject(host)
    const owner = await addMember(host, projectRef, { owner: true, handle: 'owner' })
    const thread = await startThread(host, projectRef, 'discussion')
    const run = await host.host.workerStartForAgent(owner.agent, { requestId: requestId('run'),
      threadRef: thread.threadRef, task: 'check the schedule', cwd: process.cwd() })
    settle(host, 'session:worker-1', { output: [{ type: 'text', text: 'the schedule is wrong' }], stopReason: 'completed' })
    await vi.waitFor(() => { expect(workerWakes(owner.wakes)).toContain('the schedule is wrong') })
    const wake = owner.wakes.find(message => JSON.stringify(message.content).includes('the schedule is wrong'))
    // The wake names the same fact the Thread shows, so the model can read it back.
    expect(JSON.stringify(wake)).toContain(run.workerRef)
    expect(JSON.stringify(wake)).toContain(thread.threadRef)
    expect(owner.wakes.filter(message => JSON.stringify(message.content).includes('the schedule is wrong'))).toHaveLength(1)
  })

  it('refuses an unknown or contradictory target, and a Member who does not own the Project', async () => {
    const host = await boot(new MemoryMediaPool())
    const projectRef = await createProject(host)
    const owner = await addMember(host, projectRef, { owner: true, handle: 'owner' })
    const plain = await addMember(host, projectRef, { owner: false, handle: 'plain' })
    const discussion = await startThread(host, projectRef, 'discussion')
    const taskThread = await startThread(host, projectRef, 'task')
    await expect(host.host.workerStartForAgent(owner.agent, { requestId: requestId('unknown-thread'),
      threadRef: 'thread:00000000-0000-4000-8000-00000000dead' as AgentTeamThreadRef, task: 'x', cwd: process.cwd() }))
      .rejects.toThrow(/not a Thread in this Team/)
    await expect(host.host.workerStartForAgent(owner.agent, { requestId: requestId('unknown-task'),
      taskRef: 'task:00000000-0000-4000-8000-00000000dead' as AgentTeamTaskRef, task: 'x', cwd: process.cwd() }))
      .rejects.toThrow(/not a Task in this Team/)
    await expect(host.host.workerStartForAgent(owner.agent, { requestId: requestId('conflict'),
      threadRef: discussion.threadRef, taskRef: taskThread.taskRef, task: 'x', cwd: process.cwd() }))
      .rejects.toThrow(/is not in Thread/)
    await expect(host.host.workerStartForAgent(plain.agent, { requestId: requestId('plain'),
      threadRef: discussion.threadRef, task: 'x', cwd: process.cwd() })).rejects.toThrow(/Only a current owner/)
    // No refusal reached the engine.
    expect(host.engines.starts).toEqual([])
  })

  it.each(['discussion', 'task'] as const)('refuses a Project conflicting with a %s target before recording or starting', async (kind) => {
    const host = await boot(new MemoryMediaPool())
    const projectRef = await createProject(host)
    const otherProject = await host.host.createProject({ requestId: requestId('other-project'), workspaceId: alpha,
      name: 'other', description: 'Other project' })
    const owner = await addMember(host, projectRef, { owner: true, handle: 'owner' })
    const thread = await startThread(host, projectRef, kind)
    const target = kind === 'task' ? { taskRef: thread.taskRef! } : { threadRef: thread.threadRef }
    await expect(host.host.workerStartForAgent(owner.agent, { requestId: requestId('conflicting-project'),
      projectRef: otherProject.project.projectRef, ...target, task: 'check the schedule', cwd: process.cwd() }))
      .rejects.toMatchObject({ code: 'worker_target_conflict' })
    expect(host.engines.starts).toEqual([])
    const facts = host.host.threadHistory({ workspaceId: alpha, threadRef: thread.threadRef }).facts
    expect(facts.filter(fact => fact.kind === 'activity' && fact.activity.kind === 'worker_started')).toEqual([])
  })

  it.each(['discussion', 'task'] as const)('accepts an agreeing Project and %s target but refuses a contradictory retry', async (kind) => {
    const host = await boot(new MemoryMediaPool())
    const projectRef = await createProject(host)
    const otherProject = await host.host.createProject({ requestId: requestId('other-project'), workspaceId: alpha,
      name: 'other', description: 'Other project' })
    const owner = await addMember(host, projectRef, { owner: true, handle: 'owner' })
    const thread = await startThread(host, projectRef, kind)
    const target = kind === 'task' ? { taskRef: thread.taskRef! } : { threadRef: thread.threadRef }
    const request = { requestId: requestId('agreeing-project'), projectRef, ...target,
      task: 'check the schedule', cwd: process.cwd() }
    const first = await host.host.workerStartForAgent(owner.agent, request)
    const again = await host.host.workerStartForAgent(owner.agent, request)
    expect(again.workerRef).toBe(first.workerRef)
    await expect(host.host.workerStartForAgent(owner.agent, { ...request,
      projectRef: otherProject.project.projectRef })).rejects.toMatchObject({ code: 'worker_target_conflict' })
    expect(host.engines.starts).toHaveLength(1)
  })

  // Both terminal Task states, because a run outliving its Task must not depend on
  // which one an owner picked: close ends the work, accept declares it done.
  for (const [action, resolution] of [['close', 'closed'], ['accept', 'accepted']] as const) {
    it(`keeps the result of a run whose Task is ${resolution} while it works`, async () => {
      const host = await boot(new MemoryMediaPool())
      const projectRef = await createProject(host)
      const owner = await addMember(host, projectRef, { owner: true, handle: 'owner' })
      const taskThread = await startThread(host, projectRef, 'task')
      const run = await host.host.workerStartForAgent(owner.agent, { requestId: requestId('run'),
        taskRef: taskThread.taskRef!, task: 'fix the nightly run', cwd: process.cwd() })
      const before = await host.host.readThread({ requestId: requestId('read-before'), workspaceId: alpha,
        taskRef: taskThread.taskRef! })
      await host.host.changeTask({ requestId: requestId('change'), workspaceId: alpha, taskRef: taskThread.taskRef!,
        action, baseRevision: before.thread.revision })
      settle(host, 'session:worker-1', { output: [{ type: 'text', text: 'patched the date parsing' }], stopReason: 'completed' })
      await waitRecorded(host, run.workerRef)
      // The ended Task keeps its resolution; the run's facts stay on its Thread.
      const task = (await host.host.readThread({ requestId: requestId('read-task'), workspaceId: alpha,
        taskRef: taskThread.taskRef! })).task
      expect(task?.resolution).toBe(resolution)
      const history = host.host.threadHistory({ workspaceId: alpha, taskRef: taskThread.taskRef! })
      expect(history.workerStates).toEqual([{ workerRef: run.workerRef, state: 'completed', unconfirmed: false }])
      expect(history.facts.flatMap(entry => entry.kind === 'activity'
        && (entry.activity.kind === 'worker_started' || entry.activity.kind === 'worker_settled')
        ? [entry.activity.kind] : [])).toEqual(['worker_started', 'worker_settled'])
    })
  }
})

describe('the handle a delegation needs', () => {
  it('reads only the Member identity, the Session, and the working-directory seam', async () => {
    const host = await boot(new MemoryMediaPool())
    const projectRef = await createProject(host)
    const owner = await addMember(host, projectRef, { owner: true, handle: 'owner' })
    const thread = await startThread(host, projectRef, 'discussion')
    const member = host.host['ledger']!.getMember(owner.actor.memberId)!
    // A lane has no real Agent: this stub answers for the three fields the
    // delegation is allowed to read and throws for anything else it grows into.
    const handle = new Proxy({
      id: SessionId(member.sessionId),
      session: { id: SessionId(member.sessionId) },
      ctx: { get: (name: string) => name === 'workingDirectory' ? { get: () => process.cwd() } : undefined },
    } as Record<string, unknown>, {
      get: (target, key) => {
        if (typeof key === 'symbol' || key in target) return target[key as string]
        throw new Error(`team_worker reached for agent.${String(key)}, which a lane cannot stub`)
      },
    })
    host.host['handles'].set(member.memberId, { agent: handle as unknown as Agent, dispose: async () => {} })
    const run = await host.host.workerStartForAgent(handle as unknown as Agent, { requestId: requestId('stub'),
      threadRef: thread.threadRef, task: 'check the schedule' })
    expect(run.state).toBe('running')
    expect(run.cwd).toBe(process.cwd())
  })

  it('checks the optional Workspace against the resolved target before writing or retrying a run', async () => {
    const host = await boot(new MemoryMediaPool())
    const projectRef = await createProject(host)
    const owner = await addMember(host, projectRef, { owner: true, handle: 'owner' })
    const thread = await startThread(host, projectRef, 'task')
    const request = { requestId: requestId('workspace-conflict'), taskRef: thread.taskRef!, task: 'check the tests', cwd: process.cwd() }
    const conflict = { ...request, workspaceId: beta }
    const before = host.host.threadHistory({ workspaceId: alpha, threadRef: thread.threadRef })
    await expect(host.host.workerStartForAgent(owner.agent, conflict)).rejects.toMatchObject({ code: 'worker_target_conflict' })
    expect(host.engines.starts).toHaveLength(0)
    expect(host.host.threadHistory({ workspaceId: alpha, threadRef: thread.threadRef })).toEqual(before)
    const run = await host.host.workerStartForAgent(owner.agent, { ...request, workspaceId: alpha })
    expect((await host.host.workerStartForAgent(owner.agent, request)).workerRef).toBe(run.workerRef)
    await expect(host.host.workerStartForAgent(owner.agent, conflict)).rejects.toMatchObject({ code: 'worker_target_conflict' })
    expect(host.engines.starts).toHaveLength(1)
  })

  it('defaults a cross-Workspace delegation to the target Workspace checkout when the Session cwd sits in another Workspace', async () => {
    const host = await boot(new MemoryMediaPool())
    const alphaRoot = '/tmp/team-worker-alpha'
    const betaRoot = '/tmp/team-worker-beta'
    vi.spyOn(host.ctx.workspaceRegistry, 'get').mockImplementation((id: typeof alpha) => id === alpha
      ? { id: alpha, defaultEnvironmentId: 'env:alpha', attachSession: async () => {}, archiveSession: async () => {} } as never
      : id === beta
        ? { id: beta, defaultEnvironmentId: 'env:beta', attachSession: async () => {}, archiveSession: async () => {} } as never
        : undefined)
    vi.spyOn(host.ctx.workspaceRegistry.environments, 'get').mockImplementation((envId: string) => envId === 'env:alpha'
      ? { id: envId, resources: [{ kind: 'dir', path: alphaRoot }] } as never
      : envId === 'env:beta'
        ? { id: envId, resources: [{ kind: 'dir', path: betaRoot }] } as never
        : undefined)
    const alphaProject = await createProject(host)
    const owner = await addMember(host, alphaProject, { owner: true, handle: 'owner' })
    const memberId = owner.actor.memberId
    await host.host.joinWorkspace({ requestId: requestId('join-beta'), memberId, workspaceId: beta })
    const betaProject = (await host.host.createProject({ requestId: requestId('beta-proj'), workspaceId: beta, name: 'beta-work', description: 'beta' })).project.projectRef
    await host.host.addProjectOwner({ requestId: requestId('own-beta'), workspaceId: beta, projectRef: betaProject, memberId })

    const member = host.host['ledger']!.getMember(memberId)!
    const handle = {
      id: SessionId(member.sessionId),
      session: { id: SessionId(member.sessionId) },
      ctx: { get: (name: string) => name === 'workingDirectory' ? { get: () => `${alphaRoot}/packages/app` } : undefined },
    } as unknown as Agent
    host.host['handles'].set(memberId, { agent: handle, dispose: async () => {} })

    const run = await host.host.workerStartForAgent(handle, { requestId: requestId('cross-ws-run'),
      projectRef: betaProject, task: 'inspect beta checkout' })
    expect(run.cwd).toBe(betaRoot)
  })

  it('recognizes a Workspace secondary environment directory as belonging to that Workspace', async () => {
    const host = await boot(new MemoryMediaPool())
    const alphaRoot = '/tmp/team-worker-alpha-main'
    const alphaExtra = '/tmp/team-worker-alpha-extra'
    vi.spyOn(host.ctx.workspaceRegistry, 'get').mockImplementation((id: typeof alpha) => id === alpha
      ? { id: alpha, defaultEnvironmentId: 'env:alpha', attachSession: async () => {}, archiveSession: async () => {} } as never
      : undefined)
    vi.spyOn(host.ctx.workspaceRegistry.environments, 'get').mockImplementation((envId: string) => envId === 'env:alpha'
      ? { id: envId, resources: [{ kind: 'dir', path: alphaRoot }, { kind: 'dir', path: alphaExtra }] } as never
      : undefined)
    const alphaProject = await createProject(host)
    const owner = await addMember(host, alphaProject, { owner: true, handle: 'owner' })
    const memberId = owner.actor.memberId
    const member = host.host['ledger']!.getMember(memberId)!
    const handle = {
      id: SessionId(member.sessionId),
      session: { id: SessionId(member.sessionId) },
      ctx: { get: (name: string) => name === 'workingDirectory' ? { get: () => `${alphaExtra}/sub` } : undefined },
    } as unknown as Agent
    host.host['handles'].set(memberId, { agent: handle, dispose: async () => {} })

    expect(host.host.workspacesForAgent(handle).find(entry => entry.workspaceId === alpha)?.current).toBe(true)
    const run = await host.host.workerStartForAgent(handle, { requestId: requestId('extra-dir-run'),
      projectRef: alphaProject, task: 'inspect extra directory' })
    expect(run.cwd).toBe(`${alphaExtra}/sub`)
  })
})

describe('a Host replaced while a run is working', () => {
  it('reads the run as unconfirmed and never starts it again', async () => {
    const pool = new MemoryMediaPool()
    const before = await boot(pool)
    const projectRef = await createProject(before)
    const owner = await addMember(before, projectRef, { owner: true, handle: 'owner' })
    const thread = await startThread(before, projectRef, 'discussion')
    const run = await before.host.workerStartForAgent(owner.agent, { requestId: requestId('run'),
      threadRef: thread.threadRef, task: 'check the schedule', cwd: process.cwd() })
    expect(before.engines.starts).toHaveLength(1)

    // The process that started the run is gone without recording an ending; a
    // new Host reads the same ledger and finds it still running.
    const after = await boot(pool)
    const read = await after.host.readThread({ requestId: requestId('read-after-restart'), workspaceId: alpha,
      threadRef: thread.threadRef })
    expect(read.workerStates).toEqual([{ workerRef: run.workerRef, state: 'running', unconfirmed: true }])
    expect(after.engines.starts).toEqual([])
  })
})
