import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info'
import type { TypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol'
import originalRemote from '@contexera/dsh-agent-team/remote'
// @ts-expect-error ESM script helper without ambient declaration
import { slimBrowserRemoteSource } from '../../../scripts/slim-browser-remote.mjs'

function loadTransformedRemote(code: string): TypertRemoteInfo {
  const body = code
    .replace(/^\s*import\s+\{\s*z\s*\}\s+from\s+['"]zod['"];?\s*$/m, '')
    .replace(/^\s*import\s+\{\s*createTypertRemoteInfo\s*\}\s+from\s+['"]@deepseek-ai\/dsh-typert-protocol\/remote-info['"];?\s*$/m, '')
    .replace(/^\s*export\s+const\s+TYPERT_REMOTE\s*=/m, 'const TYPERT_REMOTE =')
    .replace(/^\s*export\s+default\s+TYPERT_REMOTE;?\s*$/m, 'return TYPERT_REMOTE')
  const factory = new Function('z', 'createTypertRemoteInfo', body) as (
    zod: typeof z,
    create: typeof createTypertRemoteInfo,
  ) => TypertRemoteInfo
  return factory(z, createTypertRemoteInfo)
}

describe('slimBrowserRemoteSource', () => {
  it('preserves normal, strict, and result Zod validation while stripping LLM-only metadata', async () => {
    const remotePath = resolve(import.meta.dirname, '../../agent-team/lib/typert.remote-client.js')
    const rawSource = await readFile(remotePath, 'utf8')
    const slimSource = slimBrowserRemoteSource(rawSource, remotePath) as string
    const slimRemote = loadTransformedRemote(slimSource)

    const originalEndpoints = Object.keys(originalRemote.methods).sort()
    const slimEndpoints = Object.keys(slimRemote.methods).sort()
    expect(slimEndpoints).toEqual(originalEndpoints)

    const ownership = slimRemote.methods['agentTeam/sessionOwnership']
    expect(ownership).toBeDefined()
    expect(() => ownership!.input().create().parse({ request: 42 })).toThrow()
    expect(() => ownership!.input({ strict: true }).create().parse({ request: 42 })).toThrow()
    expect(ownership!.input().create().parse({ request: { sessionIds: ['sess:1'], extra: 'strip' } }))
      .toEqual({ request: { sessionIds: ['sess:1'] } })
    expect(() => ownership!.input({ strict: true }).create().parse({ request: { sessionIds: ['sess:1'], extra: 'reject' } }))
      .toThrow()
    expect(() => ownership!.result.create().parse(42)).toThrow()

    // Schema fields literally named `description` must remain validated even though spec metadata descriptions are stripped.
    const addMember = slimRemote.methods['agentTeam/addMember']!
    expect(() => addMember.input().create().parse({
      request: {
        requestId: 'req:1',
        workspaceId: 'ws:1',
        handle: 'alex',
        description: 123,
        presetId: 'team-member',
        projectRefs: [],
      },
    })).toThrow()

    for (const endpoint of slimEndpoints) {
      const method = slimRemote.methods[endpoint]!
      expect(() => method.input({ strict: false }).create()).not.toThrow()
      expect(() => method.input({ strict: true }).create()).not.toThrow()
      expect(() => method.result.create()).not.toThrow()
      expect(method.description).toBeUndefined()
      expect(method.sourceLocation).toBeUndefined()
      expect(method.input().jsonSchema).toBeUndefined()
      expect(method.result.jsonSchema).toBeUndefined()
    }
    expect(slimSource.length).toBeLessThan(rawSource.length * 0.55)
  })
})
