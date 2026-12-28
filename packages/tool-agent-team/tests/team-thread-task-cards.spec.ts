import { describe, expect, it, vi } from 'vitest'
import type { AgentTeamAgentMemberStatus, AgentTeamThreadRef } from '@contexera/dsh-agent-team/types'
import { renderText, teamTools } from './render-text.ts'
import {
  TEST_OWNER,
  TEST_PROJECT,
  TEST_TASK,
  callTool,
  createTestToolHost,
  testReadThreadResult,
  testTask,
} from './tool-test-host.ts'

/**
 * A discussion that spawned a Task renders that Task as a card at its creation
 * point — the same projection the Human's Thread page draws. It is current
 * state, never a fact: no unread/direct marker, no count, and no write token.
 */

const THREAD = 'thread:aaaa1111-0000-4000-8000-000000000001' as AgentTeamThreadRef
const TASK = TEST_TASK
const PROJECT = TEST_PROJECT
const OWNER = TEST_OWNER
const CARD_THREAD = 'thread:bbbb2222-0000-4000-8000-000000000002' as AgentTeamThreadRef

/** What the Host projects: the shared Main stream card, stamped with the sequence of the fact that created the Task. */
const HOST_CARD = {
  sequence: 12,
  card: {
    threadRef: CARD_THREAD,
    anchor: { messageRef: 'message:created', sender: OWNER, preview: 'Ship the importer', sequence: 12, occurredAt: '2026-10-25T03:00:00.000Z' },
    task: { taskRef: TASK, taskNumber: 7, status: 'in_review', resolution: 'open', accountable: OWNER, liveClaimOwners: [] },
    replyCount: 0, participants: [], newestSequence: 18, newestOccurredAt: '2026-10-26T09:30:00.000Z',
    newestActor: { memberId: OWNER, name: 'reeve' },
  },
}

/** What the tool hands the renderer: the model-facing fields it flattens that card down to. */
const CARD = {
  taskRef: TASK, taskNumber: 7, threadRef: CARD_THREAD,
  sequence: 12, occurredAt: '2026-10-25T03:00:00.000Z', subject: 'Ship the importer',
  status: 'in_review', resolution: 'open', accountable: OWNER,
}

const BASE = {
  workspaceId: 'workspace:alpha', projectRef: PROJECT, threadRef: THREAD, revision: 20, following: true,
  anchor: { messageRef: 'message:anchor', sender: 'member:reeve', body: 'Can we unify the importers?', sequence: 1 },
  claims: [],
}

describe('team_thread renders a discussion\'s derived Task cards', () => {
  it('a read separates current cards from acknowledged facts and background', () => {
    const text = renderText(teamTools().get('team_thread')!, { action: 'read', threadRef: THREAD }, {
      ...BASE, kind: 'read', facts: [
        { sequence: 5, kind: 'message', body: 'before the Task', sender: 'member:reeve', mentions: [], unread: false, direct: false },
        { sequence: 20, kind: 'message', body: 'after the Task', sender: 'member:tars', mentions: [], unread: true, direct: true },
      ],
      taskCards: [CARD], readThroughSequence: 20, remainingUnreadCount: 0,
    })
    const lines = text.split('\n')
    const card = lines.find(line => line.includes('[task card]'))!
    // The card names the Task, its ordinal, its current state, who is accountable, and the Thread that holds it.
    expect(card).toContain(`[task card] Task ${TASK} (#7), in_review/open`)
    expect(card).toContain(`accountable ${OWNER}`)
    expect(card).toContain('Ship the importer')
    expect(card).toContain(CARD_THREAD)
    expect(text).toContain('Current Task cards — not Thread reading')
    expect(lines.indexOf(card)).toBeGreaterThan(lines.findIndex(line => line.includes('after the Task')))
    // A card is not a fact: it carries no unread/direct marker and changes no count.
    expect(card).not.toContain('[unread]')
    expect(card).not.toContain('[direct]')
    expect(text).toContain('acknowledged 1 unread update(s)')
    expect(text).toContain('0 unread update(s) remaining')
  })

  it('a card past the batch renders after the facts, because the read orients on current state', () => {
    const text = renderText(teamTools().get('team_thread')!, { action: 'read', threadRef: THREAD }, {
      ...BASE, kind: 'read',
      facts: [{ sequence: 5, kind: 'message', body: 'the only fact', sender: 'member:reeve', mentions: [], unread: true, direct: false }],
      taskCards: [CARD], readThroughSequence: 5, remainingUnreadCount: 0,
    })
    const lines = text.split('\n')
    const fact = lines.findIndex(line => line.includes('the only fact'))
    expect(fact).toBeGreaterThanOrEqual(0)
    expect(lines.findIndex(line => line.includes('[task card]'))).toBeGreaterThan(fact)
  })

  it('a discussion with no derived Task renders no card line', () => {
    const text = renderText(teamTools().get('team_thread')!, { action: 'read', threadRef: THREAD }, {
      ...BASE, kind: 'read', facts: [], taskCards: [], readThroughSequence: 1, remainingUnreadCount: 0,
    })
    expect(text).not.toContain('[task card]')
  })

  it('history draws only the cards its own sequence window reaches, so paging never repeats one', () => {
    const tool = teamTools().get('team_thread')!
    // The newest page starts above the card's creation point, so it does not carry it yet.
    const newestPage = renderText(tool, { action: 'history', threadRef: THREAD }, {
      ...BASE, kind: 'history', facts: [{ sequence: 20, kind: 'message', body: 'newest fact', sender: 'member:tars', mentions: [] }],
      taskCards: [CARD], cursor: 20, hasMore: true,
    })
    expect(newestPage).not.toContain('[task card]')
    // The page whose window spans the creation point carries it, at that point.
    const spanning = renderText(tool, { action: 'history', threadRef: THREAD, beforeSequence: 20 }, {
      ...BASE, kind: 'history', facts: [{ sequence: 5, kind: 'message', body: 'older fact', sender: 'member:reeve', mentions: [] }],
      taskCards: [CARD], cursor: 5, hasMore: false,
    })
    const lines = spanning.split('\n')
    const fact = lines.findIndex(line => line.includes('older fact'))
    expect(fact).toBeGreaterThanOrEqual(0)
    expect(lines.findIndex(line => line.includes('[task card]'))).toBeGreaterThan(fact)
  })

  it.each([
    { boundary: 'oldest fact', sequence: 5, visible: true },
    { boundary: 'beforeSequence', sequence: 20, visible: false },
  ])('handles a card exactly at the history page $boundary', ({ sequence, visible }) => {
    const text = renderText(teamTools().get('team_thread')!, { action: 'history', threadRef: THREAD, beforeSequence: 20 }, {
      ...BASE, kind: 'history', facts: [{ sequence: 5, kind: 'message', body: 'oldest fact', sender: 'member:reeve', mentions: [] }],
      taskCards: [{ ...CARD, sequence }], cursor: 5, hasMore: true,
    })
    expect(text.includes(`[task card] Task ${TASK}`)).toBe(visible)
  })

  it('declares the card fields the render reads, because an undeclared value throws', () => {
    const schema = teamTools().get('team_thread')!.output.schema as Record<string, any>
    for (const field of ['taskRef', 'taskNumber', 'threadRef', 'sequence', 'occurredAt', 'subject', 'status', 'resolution', 'accountable']) {
      expect(schema.properties.taskCards.items.properties[field]).toBeDefined()
      expect(schema.properties.taskCards.items.required).toContain(field)
    }
  })
})

const READ_RESULT = testReadThreadResult({
  thread: { threadRef: THREAD, revision: 20 },
  anchor: {
    messageRef: 'message:anchor' as never,
    projectRef: PROJECT,
    threadRef: THREAD,
    topLevel: true,
    sender: 'member:reeve' as never,
    body: 'Can we unify the importers?',
    sequence: 1,
    occurredAt: '2026-10-25T03:00:00.000Z',
  },
})

const TASK_READ_RESULT = { ...READ_RESULT, task: testTask({ threadRef: THREAD, status: 'todo', resolution: 'open' }) }

function fakeHost(overrides: Parameters<typeof createTestToolHost>[0] = {}) {
  return createTestToolHost({
    members: (): readonly AgentTeamAgentMemberStatus[] => [],
    readThreadForAgent: vi.fn(async () => ({ ...READ_RESULT, taskCards: [HOST_CARD as never] })),
    threadHistoryForAgent: vi.fn(() => ({
      thread: READ_RESULT.thread,
      anchor: READ_RESULT.anchor,
      anchorMentions: [] as const,
      claims: [] as const,
      facts: [] as const,
      cursor: 1,
      hasMore: false,
      taskCards: [HOST_CARD as never],
    })),
    ...overrides,
  })
}
const call = (tool: Parameters<typeof callTool>[0], args: Parameters<typeof callTool>[1], host: Parameters<typeof callTool>[2]) =>
  callTool<Record<string, unknown>>(tool, args, host)

describe('team_thread acknowledges private Task reminders', () => {
  it('renders a reminder-only read as committed work, not an empty Thread', async () => {
    const reminder = { taskRef: TASK, kind: 'review-backlog' as const, recipient: OWNER, baselineSequence: 8, sequence: 20, occurredAt: '2026-10-25T04:00:00.000Z' }
    const host = fakeHost({ readThreadForAgent: vi.fn(async () => ({ ...TASK_READ_RESULT, reminders: [reminder] })) })
    const tool = teamTools().get('team_thread')!
    const result = await call(tool, { action: 'read', threadRef: THREAD }, host)
    expect(result.reminders).toEqual([reminder])
    const text = renderText(tool, { action: 'read', threadRef: THREAD }, result)
    expect(text).toContain('acknowledged 1 unread update(s)')
    expect(text).toContain('Acknowledged Task reminders')
    expect(text).toContain(`Review backlog · ${TASK} · baseline 8`)
    expect(text).not.toContain('no unread updates')
  })
})

describe('team_thread carries the derived Task cards from the Host projection', () => {
  it('a discussion read includes the cards returned alongside its facts', async () => {
    const host = fakeHost()
    const result = await call(teamTools().get('team_thread')!, { action: 'read', threadRef: THREAD }, host)
    expect(result.taskCards).toEqual([CARD])
    // The fixture's newest activity is later than its creation, so the rendered line must carry the creation instant.
    const text = renderText(teamTools().get('team_thread')!, { action: 'read', threadRef: THREAD }, result)
    const card = text.split('\n').find(line => line.includes('[task card]'))!
    expect(card).toContain('12 2026-10-25T11:00:00+08:00 [task card]')
    expect(card).not.toContain('2026-10-26T17:30:00+08:00')
  })

  it('returns the source address, quotes the event as data and shows the exact history window to recover it', async () => {
    const sources = [{ kind: 'subscription-event', ref: 'event:24', sequence: 28, preview: 'Build failed' }] as never
    const host = fakeHost({ readThreadForAgent: vi.fn(async () => ({ ...TASK_READ_RESULT, sources })) })
    const tool = teamTools().get('team_thread')!
    const args = { action: 'read', threadRef: THREAD }
    const result = await call(tool, args, host)
    expect(result.sources).toEqual(sources)
    expect(renderText(tool, args, result)).toMatch(/event:24.*beforeSequence 29.*"Build failed"/)
  })

  it('keeps large projections from blocking an unread Main message and points to its full history', async () => {
    const taskCards = Array.from({ length: 300 }, (_, index) => ({ ...HOST_CARD, sequence: 12 + index }))
    const entry = { kind: 'message', sequence: 4, occurredAt: HOST_CARD.card.anchor.occurredAt, unread: true, direct: false,
      message: { messageRef: 'message:request', body: 'One request with many Tasks', sender: OWNER }, mentions: [], taskCards }
    const read = { projectRef: PROJECT, entries: [entry], readThroughSequence: 4, visibleMessageRefs: [],
      standing: { following: true, head: 4, unreadCount: 0, directCount: 0 } }
    const host = {
      ...fakeHost(),
      readMainStreamForAgent: async () => read,
      mainStreamHistoryForAgent: () => ({ ...read, cursor: 4, hasMore: false }),
    }
    const tool = teamTools().get('team_thread')!
    const args = { action: 'read', projectRef: PROJECT }
    const result = await call(tool, args, host)
    const text = renderText(tool, args, result)
    expect(text).toContain('acknowledged 1 unread update')
    expect(text).toContain('One request with many Tasks')
    expect(text).toMatch(/more Task cards.*history.*beforeSequence 5.*limit 1/)
    const history = await call(tool, { ...args, action: 'history', beforeSequence: 5, limit: 1 }, host)
    expect((history.entries as { taskCards: unknown[] }[])[0]!.taskCards).toHaveLength(300)
  })

  it('keeps a readable Thread when there are hundreds of sources or derived Tasks', async () => {
    const sources = Array.from({ length: 300 }, (_, index) => ({
      kind: 'subscription-event', ref: 'event:' + index, sequence: index + 1, preview: 'Build failed',
    })) as never
    const taskCards = Array.from({ length: 300 }, (_, index) => ({ ...HOST_CARD, sequence: 12 + index })) as never
    const tool = teamTools().get('team_thread')!
    const args = { action: 'read', threadRef: THREAD }
    for (const links of [{ sources }, { taskCards }]) {
      const host = fakeHost({ readThreadForAgent: vi.fn(async () => ({ ...TASK_READ_RESULT, ...links })) })
      const result = await call(tool, args, host)
      expect(renderText(tool, args, result)).toMatch(/more (sources|Task cards).*team_thread history/)
    }
  })

  it('a promoted Task still shows the work its discussion spawned', async () => {
    const host = fakeHost({ readThreadForAgent: vi.fn(async () => ({ ...TASK_READ_RESULT, taskCards: [HOST_CARD as never] })) })
    const result = await call(teamTools().get('team_thread')!, { action: 'read', threadRef: THREAD }, host)
    expect(result.taskCards).toEqual([CARD])
  })

  it('a history page returns the cards the Host projected', async () => {
    const host = fakeHost()
    const result = await call(teamTools().get('team_thread')!, { action: 'history', threadRef: THREAD }, host)
    expect(result.taskCards).toEqual([CARD])
  })
})
