import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { defineTool, type ToolDefinition } from '@deepseek-ai/dsh-tools'
import { afterAll, describe, expect, it } from 'vitest'
import { McpToolLoader, publicToolName, type McpToolRegistrar } from '../src/native-mcp-loader.ts'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const BUILD_SCRIPT = join(REPO_ROOT, 'scripts/build-native-mcp-loader.mjs')

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function createStubAgent(): Agent {
  return {} as Agent
}

function createSampleTool(name: string, description: string): ToolDefinition {
  return defineTool({
    name,
    description,
    parameters: {},
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    execute: async () => 'ok',
  })
}

describe('native-mcp-loader thin boundary', () => {
  it('re-exports real DSH publicToolName behavior in Vitest', () => {
    expect(publicToolName('github', 'list_issues')).toBe('mcp__github__list_issues')

    const normalized = publicToolName('my.srv', 'get/item')
    expect(normalized).toMatch(/^mcp__my_srv__get_item_[0-9a-f]{12}$/)
    expect(publicToolName('my_srv', 'get_item')).toBe('mcp__my_srv__get_item')
    expect(normalized).not.toBe(publicToolName('my_srv', 'get_item'))

    const longName = publicToolName('github', 'a'.repeat(80))
    expect(longName.length).toBe(64)
    expect(longName).toMatch(/^mcp__github__a+_[0-9a-f]{12}$/)
  })

  it('re-exports real DSH McpToolLoader behavior including surrogate-safe catalog truncation and atomic load', async () => {
    const ctx = new Context()
    try {
      const registered: ToolDefinition[] = []
      const registrar: McpToolRegistrar = {
        register(_scopeCtx, definition) {
          registered.push(definition)
          return () => {
            const idx = registered.indexOf(definition)
            if (idx >= 0) registered.splice(idx, 1)
          }
        },
      }

      const loader = new McpToolLoader(ctx, 'github', 10, registrar)
      expect(loader.name).toBe('mcp__github__load_tools')

      // 6 ASCII chars + 2-code-unit emoji = 8 code units; maxLength 10 -> cut at 7 splits surrogate pair, must drop high surrogate.
      const issueTool = createSampleTool(publicToolName('github', 'list_issues'), '123456\u{1F680}tail')
      const withdraw = loader.publish(new Map([['list_issues', issueTool]]))

      expect(loader.size).toBe(1)
      expect(registered.map(tool => tool.name)).toEqual(['mcp__github__load_tools'])
      const catalog = loader.catalog()
      expect(catalog).toContain('### On-demand tools from MCP server github')
      expect(catalog).toContain('- list_issues: 123456...')
      expect(/[\uD800-\uDFFF]/.test(catalog)).toBe(false)

      const loaderTool = registered[0]!
      const agent = createStubAgent()
      const exec = { agent, signal: new AbortController().signal } as Parameters<ToolDefinition['execute']>[1]

      await expect(loaderTool.execute({ tools: ['list_issues', 'missing_tool'] }, exec))
        .rejects.toThrow(/does not offer "missing_tool"/)
      expect(registered.map(tool => tool.name)).toEqual(['mcp__github__load_tools'])

      const loadedResult = await loaderTool.execute({ tools: ['list_issues'] }, exec)
      expect(loadedResult).toBe('Loaded: mcp__github__list_issues.')
      expect(registered.map(tool => tool.name)).toEqual([
        'mcp__github__load_tools',
        'mcp__github__list_issues',
      ])

      const repeatResult = await loaderTool.execute({ tools: ['list_issues'] }, exec)
      expect(repeatResult).toBe('Already loaded: mcp__github__list_issues.')

      withdraw()
      expect(loader.size).toBe(0)
      expect(loader.catalog()).toBe('')
      expect(registered).toEqual([])
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('builds a plain-Node ESM bundle with only allowed peer imports, MIT attribution, and no runtime dependency on dsh-mcp-client or dsh-output-retention', () => {
    const workDir = makeTempDir('native-mcp-loader-build-')
    const outFile = join(workDir, 'native-mcp-loader.js')

    execFileSync(process.execPath, [BUILD_SCRIPT, '--out', outFile], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })

    const code = readFileSync(outFile, 'utf8')
    expect(code).toContain('MIT License')
    expect(code).toContain('Copyright (c) 2026 DeepSeek')
    expect(code).toContain('@deepseek-ai/dsh-mcp-client')
    expect(code).toContain('@deepseek-ai/dsh-output-retention')

    const importedSpecifiers = new Set<string>()
    for (const match of code.matchAll(/(?:^|\n)\s*import\b[^'"]*['"]([^'"]+)['"]/g)) {
      importedSpecifiers.add(match[1]!)
    }
    for (const match of code.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      importedSpecifiers.add(match[1]!)
    }
    expect([...importedSpecifiers].sort()).toEqual([
      '@deepseek-ai/dsh-scope',
      '@deepseek-ai/dsh-tools',
      'node:crypto',
    ])
    expect(code).not.toContain('deepseek-harness')
    expect(code).not.toContain('@modelcontextprotocol/')

    // Assemble an isolated runtime node_modules without dsh-mcp-client or dsh-output-retention.
    const scopeDir = join(workDir, 'node_modules', '@deepseek-ai')
    mkdirSync(scopeDir, { recursive: true })
    const repoScopeDir = join(REPO_ROOT, 'node_modules', '@deepseek-ai')
    for (const entry of ['cordis', 'dsh-scope', 'dsh-tools']) {
      symlinkSync(
        join(repoScopeDir, entry),
        join(scopeDir, entry),
        process.platform === 'win32' ? 'junction' : 'dir',
      )
    }

    const runnerPath = join(workDir, 'verify.mjs')
    writeFileSync(
      runnerPath,
      `
import { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { McpToolLoader, publicToolName } from ${JSON.stringify(pathToFileURL(outFile).href)}

const ctx = new Context()
try {
  const registered = []
  const registrar = {
    register(_scopeCtx, definition) {
      registered.push(definition)
      return () => {
        const idx = registered.indexOf(definition)
        if (idx >= 0) registered.splice(idx, 1)
      }
    },
  }
  const loader = new McpToolLoader(ctx, 'github', 10, registrar)
  const sample = defineTool({
    name: publicToolName('github', 'list_issues'),
    description: '123456\\u{1F680}tail',
    parameters: {},
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: String(v) }] },
    execute: async () => 'ok',
  })
  const withdraw = loader.publish(new Map([['list_issues', sample]]))
  const catalog = loader.catalog()
  const exec = { agent: {}, signal: new AbortController().signal }
  let rejected = false
  try {
    await registered[0].execute({ tools: ['list_issues', 'bad'] }, exec)
  } catch (err) {
    rejected = String(err.message).includes('does not offer "bad"')
  }
  const loaded = await registered[0].execute({ tools: ['list_issues'] }, exec)
  const afterLoadNames = registered.map(t => t.name)
  withdraw()
  console.log(JSON.stringify({
    cleanName: publicToolName('github', 'list_issues'),
    specialName: publicToolName('my.srv', 'get/item'),
    longName: publicToolName('github', 'a'.repeat(80)),
    loaderName: loader.name,
    catalogHasSafeTruncation: catalog.includes('- list_issues: 123456...') && !/[\\uD800-\\uDFFF]/.test(catalog),
    rejected,
    loaded,
    afterLoadNames,
    afterWithdrawCount: registered.length,
  }))
} finally {
  await ctx.fiber.dispose()
}
`,
      'utf8',
    )

    const env = { ...process.env }
    delete env.NODE_OPTIONS
    const stdout = execFileSync(process.execPath, [runnerPath], {
      cwd: workDir,
      env,
      encoding: 'utf8',
    })
    const result = JSON.parse(stdout)
    expect(result).toEqual({
      cleanName: publicToolName('github', 'list_issues'),
      specialName: publicToolName('my.srv', 'get/item'),
      longName: publicToolName('github', 'a'.repeat(80)),
      loaderName: 'mcp__github__load_tools',
      catalogHasSafeTruncation: true,
      rejected: true,
      loaded: 'Loaded: mcp__github__list_issues.',
      afterLoadNames: ['mcp__github__load_tools', 'mcp__github__list_issues'],
      afterWithdrawCount: 0,
    })
  })
})
