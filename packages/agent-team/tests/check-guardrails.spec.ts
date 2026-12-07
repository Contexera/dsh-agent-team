import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const run = promisify(execFile)
const script = fileURLToPath(new URL('../../../scripts/check-guardrails.mjs', import.meta.url))

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ax-guardrails-'))
  await mkdir(join(root, 'packages', 'agent-team', 'src'), { recursive: true })
  await mkdir(join(root, 'packages', 'client-agent-team', 'src', 'client'), { recursive: true })
  await writeFile(join(root, 'packages', 'agent-team', 'src', 'helper.ts'), 'export const helper = 1\n')
  await writeFile(join(root, 'packages', 'client-agent-team', 'src', 'client', 'ok.ts'), "import { helper } from './local.ts'\nexport const ok = helper\n")
  await writeFile(join(root, 'packages', 'client-agent-team', 'src', 'client', 'local.ts'), 'export const helper = 1\n')
  await writeFile(join(root, 'AGENTS.md'), '# Repo\nMinimal.\n')
  await writeFile(
    join(root, 'cordis.patch.yml'),
    [
      '- insert:',
      '    - id: scope',
      '      name: cordis:group',
      '      isolate:',
      '        agentPresets: true',
      '      config:',
      '        - id: preset-member',
      '          name: "@deepseek-ai/dsh-agent-preset"',
      '          config:',
      '            id: team-member',
      '            plugins:',
      '              - id: tools',
      '                name: "@contexera/dsh-agent-team/tools"',
      '                config:',
      '                  only: [team_view]',
      '',
    ].join('\n'),
  )
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const check = async (): Promise<{ code: number; output: string }> => {
  try {
    const { stdout } = await run(process.execPath, [script, '--root', root])
    return { code: 0, output: stdout }
  } catch (error) {
    const failure = error as { code?: number; stderr?: string; stdout?: string }
    return { code: failure.code ?? -1, output: failure.stderr ?? failure.stdout ?? '' }
  }
}

describe('architectural guardrail check (red-to-green mutation proofs)', () => {
  it('passes on a clean fixture tree', async () => {
    const result = await check()
    expect(result.code, result.output).toBe(0)
    expect(result.output).toContain('3 source file(s) scanned')
    expect(result.output).toContain('1 isolated tool preset mount(s) verified')
  })

  it('catches relative local imports missing an explicit extension and prints fix guidance', async () => {
    await writeFile(
      join(root, 'packages', 'agent-team', 'src', 'bad-import.ts'),
      "import { helper } from './helper'\nexport const x = helper\n",
    )
    const result = await check()
    expect(result.code).toBe(1)
    expect(result.output).toContain('[explicit-local-import-extension]')
    expect(result.output).toContain("Add '.ts' or '.tsx'")
  })

  it('catches bare slots.register() outside ctx.slots.inject() in Client source', async () => {
    await writeFile(
      join(root, 'packages', 'client-agent-team', 'src', 'client', 'bad-slot.ts'),
      "export function mount(ctx: any) { ctx.slots.register({ name: 'main' }, () => null) }\n",
    )
    const result = await check()
    expect(result.code).toBe(1)
    expect(result.output).toContain('[client-slot-register-inside-inject]')
    expect(result.output).toContain('ctx.slots.inject')
  })

  it('allows slots.register() wrapped inside ctx.slots.inject() in Client source', async () => {
    await writeFile(
      join(root, 'packages', 'client-agent-team', 'src', 'client', 'good-slot.ts'),
      "export function mount(ctx: any) { ctx.slots.inject('main', () => ctx.slots.register({ name: 'main' }, () => null)) }\n",
    )
    const result = await check()
    expect(result.code, result.output).toBe(0)
  })

  it('catches sidebar.workspaces.directoryFlow redeclaration in Client source', async () => {
    await writeFile(
      join(root, 'packages', 'client-agent-team', 'src', 'client', 'bad-flow.ts'),
      "export const slotName = 'sidebar.workspaces.directoryFlow'\n",
    )
    const result = await check()
    expect(result.code).toBe(1)
    expect(result.output).toContain('[client-no-directory-flow-redeclaration]')
    expect(result.output).toContain('SlotCore')
  })

  it('catches Client source importing Host-only authority subpaths', async () => {
    await writeFile(
      join(root, 'packages', 'client-agent-team', 'src', 'client', 'bad-authority.ts'),
      "import type { AgentTeamService } from '@contexera/dsh-agent-team/host'\nexport type T = AgentTeamService\n",
    )
    const result = await check()
    expect(result.code).toBe(1)
    expect(result.output).toContain('[client-no-host-authority-imports]')
    expect(result.output).toContain('@contexera/dsh-agent-team/remote')
  })

  it('catches Team tools mounted outside isolated team-member/team-manager presets', async () => {
    await writeFile(
      join(root, 'cordis.patch.yml'),
      [
        '- insert:',
        '    - id: leaky-tools',
        '      name: "@contexera/dsh-agent-team/tools"',
        '      config:',
        '        only: [team_view]',
        '',
      ].join('\n'),
    )
    const result = await check()
    expect(result.code).toBe(1)
    expect(result.output).toContain('[cordis-preset-isolation]')
    expect(result.output).toContain('ordinary Sessions')
  })

  it('catches AGENTS.md exceeding its always-on context byte budget', async () => {
    await writeFile(join(root, 'AGENTS.md'), 'x'.repeat(5000))
    const result = await check()
    expect(result.code).toBe(1)
    expect(result.output).toContain('[agents-md-budget]')
    expect(result.output).toContain('scripts/check-guardrails.mjs')
  })

  it('catches condensed reference docs exceeding their whole-document byte budget', async () => {
    await mkdir(join(root, 'docs', 'architecture'), { recursive: true })
    await writeFile(join(root, 'docs', 'architecture', 'tools-and-preset.md'), 'x'.repeat(9000))
    const result = await check()
    expect(result.code).toBe(1)
    expect(result.output).toContain('[doc-byte-budget]')
    expect(result.output).toContain('docs/architecture/tools-and-preset.md')
  })
})
