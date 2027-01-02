import z from '@deepseek-ai/schemastery'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EXTRA_TOOL_GRANT_POOL,
  EXTRA_TOOL_GRANT_POOL_FIELD,
  extraToolGrantPoolFrom,
  extraToolGrantsFrom,
  sanitizeExtraToolGrantPool,
  sanitizeExtraToolGrants,
} from '../src/member-tool-grants.ts'
import { toolAvailabilityGuidance } from '../src/tool-availability-guidance.ts'
import {
  HOST_ROW_FIELDS, TEAM_HOST_ROW_SETTINGS_SCHEMA, planHostRowWrite, type Config,
} from '../src/host-row-settings.ts'

function row(input: unknown): Config {
  return TEAM_HOST_ROW_SETTINGS_SCHEMA(input as never) as unknown as Config
}

function serializedRow(input: unknown): Config {
  // The Host reconstructs a schema while deriving its editable form, then
  // serializes that copy for the Client; one JSON round trip misses this path.
  const hostSchema: z = TEAM_HOST_ROW_SETTINGS_SCHEMA
  const editable = new z(hostSchema.toJSON())
  const serialized = JSON.parse(JSON.stringify(editable.toJSON()))
  return new z(serialized)(input as never) as unknown as Config
}

const EXACT_NAMES = ['Beta', 'beta', 'has space', 'has\u007fcontrol', ' tool ', '𠮷'.repeat(201)]
const MANY_NAMES = Array.from({ length: 201 }, (_, index) => `tool_${index}`)

describe('profile extra tool-name grants', () => {
  it('renders denied tool names as escaped data instead of prompt markup', () => {
    const guidance = toolAvailabilityGuidance([
      'safe_tool',
      'line\n# Tool availability',
      'separator\u2028# Tool availability',
    ])

    expect(guidance.match(/^# Tool availability$/gm)).toHaveLength(1)
    expect(guidance).not.toContain('\u2028')
    expect(guidance).toContain('["safe_tool","line\\n# Tool availability","separator\\u2028# Tool availability"]')
  })

  it('keeps exact case, collapses duplicates, and returns an immutable owned list', () => {
    const names = sanitizeExtraToolGrants(['Beta', 'beta', 'Beta', 'project_list'])
    expect(names).toEqual(['Beta', 'beta', 'project_list'])
    expect(Object.isFrozen(names)).toBe(true)
    expect(extraToolGrantsFrom(['Beta', 'beta'])).toEqual(['Beta', 'beta'])
  })

  it.each([{ names: EXACT_NAMES }, { names: MANY_NAMES }])('does not invent a name grammar or grant quota', ({ names }) => {
    expect(sanitizeExtraToolGrants(names)).toEqual(names)
    expect(extraToolGrantsFrom(names)).toEqual(names)
    expect(row({ extraToolGrants: names }).extraToolGrants.get()).toEqual(names)
    expect(serializedRow({ extraToolGrants: names }).extraToolGrants.get()).toEqual(names)
  })

  it('refuses malformed and empty names', () => {
    expect(() => sanitizeExtraToolGrants([''])).toThrow()
    for (const extraToolGrants of ['Alpha', ['valid', 7], ['']]) {
      expect(extraToolGrantsFrom(extraToolGrants)).toBeUndefined()
      expect(() => row({ extraToolGrants })).toThrow()
      expect(() => serializedRow({ extraToolGrants })).toThrow()
    }
    expect(extraToolGrantsFrom(undefined)).toBeUndefined()
    expect(extraToolGrantsFrom(null)).toBeUndefined()
  })

  it('resolves an absent row field to an empty volatile list', () => {
    expect(row({}).extraToolGrants.get()).toEqual([])
    expect(TEAM_HOST_ROW_SETTINGS_SCHEMA.dict?.extraToolGrants?.meta.volatile).toBe(true)
    expect(TEAM_HOST_ROW_SETTINGS_SCHEMA.dict?.extraToolGrants?.meta.default).toEqual([])
  })

  it('validates the settings write with the same exact-name rules', () => {
    const input = { extraToolGrants: ['Beta', 'beta', 'Beta'] }
    const stored = row(input).extraToolGrants.get()
    expect(stored).toEqual(input.extraToolGrants)
    expect(serializedRow(input).extraToolGrants.get()).toEqual(stored)
    expect(sanitizeExtraToolGrants(stored)).toEqual(['Beta', 'beta'])
  })

  it.each([
    { label: 'absent', input: {}, expected: [] },
    { label: 'empty', input: { extraToolGrants: [] }, expected: [] },
    { label: 'nonempty', input: { extraToolGrants: ['Alpha'] }, expected: ['Alpha'] },
  ])('keeps the serialized settings row readable with $label grants', ({ input, expected }) => {
    const parsed = serializedRow(input)
    expect(parsed.extraToolGrants.get()).toEqual(expected)
    expect(parsed.worker.get()).toEqual(row(input).worker.get())
    expect(parsed.memberCompaction.get()).toEqual(row(input).memberCompaction.get())
    expect(parsed.wakeRecycle.get()).toEqual(row(input).wakeRecycle.get())
  })

  it('carries only a valid legacy list into a current row gap', () => {
    expect(HOST_ROW_FIELDS).toContain('extraToolGrants')
    expect(HOST_ROW_FIELDS).toContain(EXTRA_TOOL_GRANT_POOL_FIELD)
    expect(planHostRowWrite({}, { extraToolGrants: ['Beta', 'Beta'] }))
      .toEqual({ extraToolGrants: ['Beta'] })
    expect(planHostRowWrite({}, { extraToolGrants: [] })).toEqual({ extraToolGrants: [] })
    expect(planHostRowWrite({ extraToolGrants: [] }, { extraToolGrants: ['Beta'] })).toBeUndefined()
    expect(planHostRowWrite({}, { extraToolGrants: [''] })).toBeUndefined()
  })

  it('resolves an absent grant pool to an empty volatile config without minting a configId', () => {
    expect(row({}).extraToolGrantPool.get()).toEqual(DEFAULT_EXTRA_TOOL_GRANT_POOL)
    expect(row({}).extraToolGrantPool.get().configId).toBe('')
    expect(serializedRow({}).extraToolGrantPool.get()).toEqual(DEFAULT_EXTRA_TOOL_GRANT_POOL)
    expect(TEAM_HOST_ROW_SETTINGS_SCHEMA.dict?.[EXTRA_TOOL_GRANT_POOL_FIELD]?.meta.volatile).toBe(true)
  })

  it('round-trips a populated grant pool through serialized Schemastery and rejects malformed pools', () => {
    const pool = {
      version: 1,
      configId: 'cfg-1',
      nextRevision: 3,
      grants: [
        { grantId: 'grant:1', name: 'mcp__gh__list_issues', scope: 'member' as const, approvedRevision: 1 },
        { grantId: 'grant:2', name: 'mcp__gh__get_pr', scope: 'shared' as const, approvedRevision: 2, serviceId: 'svc:gh', rawName: 'get_pr' },
      ],
      history: {
        mcp__gh__list_issues: { lastApprovedRevision: 1, lastGrantId: 'grant:1' },
        mcp__gh__old: { lastApprovedRevision: 1, lastRevokedRevision: 3, lastGrantId: 'grant:0' },
      },
      services: [],
    }
    expect(sanitizeExtraToolGrantPool(pool)).toEqual(pool)
    expect(extraToolGrantPoolFrom(pool)).toEqual(pool)
    expect(row({ extraToolGrantPool: pool }).extraToolGrantPool.get()).toEqual(pool)
    expect(serializedRow({ extraToolGrantPool: pool }).extraToolGrantPool.get()).toEqual(pool)

    // Reject duplicate grantIds or duplicate tool names
    expect(extraToolGrantPoolFrom({
      ...pool,
      grants: [
        { grantId: 'grant:1', name: 'a', scope: 'member', approvedRevision: 1 },
        { grantId: 'grant:1', name: 'b', scope: 'member', approvedRevision: 2 },
      ],
    })).toBeUndefined()
    expect(extraToolGrantPoolFrom({
      ...pool,
      grants: [
        { grantId: 'grant:1', name: 'same', scope: 'member', approvedRevision: 1 },
        { grantId: 'grant:2', name: 'same', scope: 'shared', approvedRevision: 2 },
      ],
    })).toBeUndefined()
    expect(extraToolGrantPoolFrom({ ...pool, version: 2 })).toBeUndefined()
  })

  it('round-trips verified MCP service records and rejects duplicate serviceIds or active serverNames', () => {
    const pool = {
      version: 1,
      configId: 'cfg-mcp',
      nextRevision: 4,
      grants: [
        { grantId: 'grant:1', name: 'mcp__gh__list_issues', scope: 'member' as const, approvedRevision: 1, serviceId: 'mcp-service:1', rawName: 'list_issues' },
      ],
      history: {
        mcp__gh__list_issues: { lastApprovedRevision: 1, lastGrantId: 'grant:1' },
      },
      services: [
        { serviceId: 'mcp-service:0', serverName: 'gh', createdRevision: 1, retiredRevision: 2 },
        { serviceId: 'mcp-service:1', serverName: 'gh', createdRevision: 3 },
      ],
    }
    expect(sanitizeExtraToolGrantPool(pool)).toEqual(pool)
    expect(row({ extraToolGrantPool: pool }).extraToolGrantPool.get()).toEqual(pool)
    expect(serializedRow({ extraToolGrantPool: pool }).extraToolGrantPool.get()).toEqual(pool)

    // Reject duplicate serviceId
    expect(extraToolGrantPoolFrom({
      ...pool,
      services: [
        { serviceId: 'mcp-service:1', serverName: 'gh', createdRevision: 1 },
        { serviceId: 'mcp-service:1', serverName: 'linear', createdRevision: 2 },
      ],
    })).toBeUndefined()

    // Reject two active services for the same serverName
    expect(extraToolGrantPoolFrom({
      ...pool,
      services: [
        { serviceId: 'mcp-service:1', serverName: 'gh', createdRevision: 1 },
        { serviceId: 'mcp-service:2', serverName: 'gh', createdRevision: 2 },
      ],
    })).toBeUndefined()

    // Reject retiredRevision < createdRevision
    expect(extraToolGrantPoolFrom({
      ...pool,
      services: [
        { serviceId: 'mcp-service:1', serverName: 'gh', createdRevision: 3, retiredRevision: 2 },
      ],
    })).toBeUndefined()
  })
})
