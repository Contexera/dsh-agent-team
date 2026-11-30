import { describe, expect, it } from 'vitest'
import type { AgentTeamActivity, AgentTeamClaim, AgentTeamWorkerStateView } from '@contexera/dsh-agent-team/types'
import { zh } from '../src/client/locales.ts'
import type { TeamConversationProps } from '../src/client/slots.ts'
import { formatActivity } from '../src/client/activity-copy.ts'
import { HUMAN_MEMBER_ID } from '../src/client/message-mentions.ts'

const t = ((key: keyof typeof zh, params?: Record<string, string | number>) => {
  let value: string = zh[key]
  for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, String(replacement))
  return value
}) as TeamConversationProps['t']

const base = { activityRef: 'activity:1', taskRef: 'task:1', threadRef: 'thread:1', actor: 'member:builder', sequence: 3 }
const claim = { claimRef: 'claim:1', taskRef: 'task:1', threadRef: 'thread:1', owner: 'member:builder', direction: '实现 API', normalizedDirection: '实现 api', state: 'active' } as AgentTeamClaim

function activity(value: Record<string, unknown>): AgentTeamActivity {
  return { ...base, ...value } as AgentTeamActivity
}

describe('Activity copy', () => {
  it('formats every Activity kind without exposing refs or enums', () => {
    const expected = [
      ['claim', 'builder 认领了「实现 API」'],
      ['done', 'builder 完成了「实现 API」'],
      ['release', 'builder 释放了「实现 API」'],
      ['claims_released', 'builder 因成员权限变化释放了 1 个 Claim'],
      ['accept', 'builder 验收了此 Task'],
      ['close', 'builder 关闭了此 Task'],
      ['reopen', 'builder 重新打开了此 Task'],
      ['transfer', 'builder 把负责人从 builder 转交给 builder'],
    ] as const
    for (const [kind, text] of expected) {
      const claimFields = kind === 'claim' || kind === 'done' || kind === 'release' ? { claimRef: claim.claimRef }
        : kind === 'claims_released' ? { claimRefs: [claim.claimRef] }
          : kind === 'transfer' ? { from: HUMAN_MEMBER_ID, to: HUMAN_MEMBER_ID } : {}
      const rendered = formatActivity(activity({ kind, ...claimFields }), { t, actorName: () => 'builder', claims: [claim] })
      expect(rendered).toBe(text)
      expect(rendered).not.toContain('member:')
      expect(rendered).not.toContain('claim:')
    }
    const moved = formatActivity(activity({ kind: 'transfer', from: HUMAN_MEMBER_ID, to: HUMAN_MEMBER_ID }),
      { t, actorName: memberId => (memberId === HUMAN_MEMBER_ID ? 'human' : 'builder'), claims: [claim] })
    expect(moved).toBe('builder 把负责人从 human 转交给 human')
  })

  it('states a Worker run in one row each, taking the started row\u2019s word from the derived table', () => {
    const render = (value: Record<string, unknown>, states?: readonly AgentTeamWorkerStateView[]): string => formatActivity(
      activity(value),
      { t, actorName: () => 'builder', claims: [], ...(states === undefined ? {} : { workerStates: new Map(states.map(view => [view.workerRef, view])) }) },
    )
    const started = { kind: 'worker_started', projectRef: 'project:1', workerRef: 'worker:1', engine: 'codex' }
    const settled = { kind: 'worker_settled', projectRef: 'project:1', workerRef: 'worker:1', engine: 'codex' }
    const view = (state: AgentTeamWorkerStateView['state'], unconfirmed = false): AgentTeamWorkerStateView =>
      ({ workerRef: 'worker:1' as AgentTeamWorkerStateView['workerRef'], state, unconfirmed })
    // The fact itself never carries a state word: with no table entry the row says only that it began.
    expect(render(started)).toBe('builder 派出了 Codex Worker')
    expect(render(started, [view('running')])).toBe('builder 派出了 Codex Worker（运行中）')
    expect(render(started, [view('running', true)])).toBe('builder 派出了 Codex Worker（结果未确认）')
    // The table is a run's whole durable state, so a settled fact sitting outside this window still
    // reads as settled instead of falling back to "unconfirmed".
    expect(render(started, [view('completed')])).toBe('builder 派出了 Codex Worker')
    expect(render(started, [view('failed')])).toBe('builder 派出了 Codex Worker')
    // A neighbouring run's entry never answers for this one.
    expect(render(started, [{ workerRef: 'worker:2' as AgentTeamWorkerStateView['workerRef'], state: 'running', unconfirmed: true }]))
      .toBe('builder 派出了 Codex Worker')
    expect(render({ ...settled, state: 'completed' })).toBe('builder 的 Codex Worker 完成')
    expect(render({ ...settled, state: 'failed' })).toBe('builder 的 Codex Worker 失败')
    expect(render({ ...settled, state: 'failed', reason: 'codex 不在 PATH 里' })).toBe('builder 的 Codex Worker 失败：codex 不在 PATH 里')
    expect(render({ ...settled, state: 'stopped' })).toBe('builder 的 Codex Worker 已停止')
    expect(render({ ...settled, state: 'stopped', reason: 'Host 卸载' })).toBe('builder 的 Codex Worker 已停止：Host 卸载')
    // One engine spelling for both faces: the activity row reads the same copy the settings page does.
    expect(render({ ...settled, engine: 'claude', state: 'completed' })).toBe('builder 的 Claude Worker 完成')
  })
})
