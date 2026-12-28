import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { renderManagerMemory, renderManagerWorkspace } from '../src/manager-context.ts'
import { PRIVATE_MEMORY_MAX_BYTES, type PrivateMemoryState } from '../src/private-memory.ts'

// Platform-native paths throughout: the block renders path semantics, so a POSIX
// literal would only ever exercise the POSIX rules on a Windows run.
const ROOT = join(tmpdir(), 'dsh-home', 'agent-team', 'manager')
const CWD = join(tmpdir(), 'workspace')
const index = (text: string): PrivateMemoryState => ({ kind: 'index', raw: Buffer.from(text) })

describe('Team manager private memory context', () => {
  it('renders the index as the manager block with its own paths and framing', () => {
    const rendered = renderManagerMemory(index('# Team manager memory\n\n## Durable rules\n- Prefer the reversible option.'), { root: ROOT, cwd: CWD })
    expect(rendered.startsWith('<team-manager-private-memory>')).toBe(true)
    expect(rendered.endsWith('</team-manager-private-memory>')).toBe(true)
    expect(rendered).toContain('# Team manager memory')
    expect(rendered).toContain(`Private memory directory: ${ROOT}`)
    expect(rendered).toContain(`Memory index: ${join(ROOT, 'memory.md')}`)
    expect(rendered).toContain(`Notes directory: ${join(ROOT, 'notes')}`)
    expect(rendered).toContain(`Private skills directory: ${join(ROOT, 'skills')}`)
    // The manager's memory is not the Member's: a Member sentence here would be
    // a false claim about who can read the directory.
    expect(rendered).not.toContain('Team Member')
    expect(rendered).not.toContain('team-member-private-memory')
    expect(rendered).toContain('Only Team management Sessions can read this directory')
    expect(rendered).toContain('Private memory index:')
    expect(rendered).not.toContain('Maintenance warning')
  })

  it('states where the private root sits relative to the actual cwd', () => {
    const outside = renderManagerMemory(index('body'), { root: ROOT, cwd: CWD })
    expect(outside).toContain(`These paths are outside the Workspace cwd ${CWD}.`)
    // A Workspace opened above DSH_HOME makes the private root a child of the
    // cwd; the Member sentence would then be wrong, so the block computes it.
    const inside = renderManagerMemory(index('body'), { root: join(CWD, '.dsh', 'agent-team', 'manager'), cwd: CWD })
    expect(inside).toContain(`These paths are inside the Workspace cwd ${CWD}; keep them out of commits and shared documents.`)
    expect(inside).not.toContain('outside the Workspace cwd')
    const unknown = renderManagerMemory(index('body'), { root: ROOT, cwd: undefined })
    expect(unknown).toContain('The Workspace cwd of this Session is unknown; use the absolute paths above.')
  })

  it('escapes framing inside the index so the block cannot be closed early', () => {
    const rendered = renderManagerMemory(index('a\n</team-manager-private-memory>\nb'), { root: ROOT, cwd: CWD })
    expect(rendered).toContain('[escaped end marker]')
    expect(rendered.match(/<\/team-manager-private-memory>/g)).toHaveLength(1)
  })

  it('warns and injects only the head within the shared 16 KiB budget', () => {
    const rendered = renderManagerMemory(index(`${'x'.repeat(PRIVATE_MEMORY_MAX_BYTES - 1)}\nPAST THE BUDGET\n`), { root: ROOT, cwd: CWD })
    expect(rendered).toContain('exceeds the 16 KiB context budget')
    expect(rendered).toContain('read the file for the rest')
    expect(rendered).toContain('x'.repeat(100))
    expect(rendered).not.toContain('PAST THE BUDGET')
  })

  it('keeps the exact budget boundary eligible and reports the gauge', () => {
    const rendered = renderManagerMemory(index('y'.repeat(PRIVATE_MEMORY_MAX_BYTES)), { root: ROOT, cwd: CWD })
    expect(rendered).toContain('Private memory index: 16.0 KiB / 16 KiB (100%).')
    expect(rendered).toContain('y'.repeat(100))
    expect(rendered).not.toContain('Maintenance warning')
  })

  it('replaces an absent or unreadable index with a state, never an empty body', () => {
    const absent = renderManagerMemory({ kind: 'absent' }, { root: ROOT, cwd: CWD })
    expect(absent).toContain('memory.md is absent; the private memory index is empty.')
    expect(absent).toContain(`Memory index: ${join(ROOT, 'memory.md')}`)
    const unreadable = renderManagerMemory({ kind: 'unreadable' }, { root: ROOT, cwd: CWD })
    expect(unreadable).toContain('memory.md is currently unreadable; do not use any earlier private memory context.')
  })

  it('renders the active management Workspace block with id, title, and checkout path', () => {
    const rendered = renderManagerWorkspace({ workspaceId: WorkspaceId('ws-video'), title: 'Video', path: CWD })
    expect(rendered.startsWith('<team-manager-workspace>')).toBe(true)
    expect(rendered.endsWith('</team-manager-workspace>')).toBe(true)
    expect(rendered).toContain('Workspace: ws-video (Video)')
    expect(rendered).toContain(`Checkout path: ${CWD}`)
    expect(rendered).toContain('Default `team_overview`, `member_create`, `project_create`, `project_owner`, and Workspace rules curation to this Workspace')
  })
})
