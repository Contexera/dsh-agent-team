import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, it } from 'vitest'

const script = fileURLToPath(new URL('../../../scripts/check-core-skills.mjs', import.meta.url))
const skillPath = 'packages/agent-team/core-skills/example'
const description = 'Find the relevant reference before completing the example task.'
const header = `---\nname: example\ndescription: >-\n  ${description}\n---\n`
let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'core-skills-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

async function write(name: string, contents: string) {
  const file = join(root, skillPath, name)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, contents)
}

const run = () => spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' })

it('accepts folded YAML and a percent-encoded reference with a query and fragment', async () => {
  await write('SKILL.md', `${header}\n[Guide](<references/my%20guide.md?view=short#details>)\n[Local](#intro)\n`)
  await write('references/my guide.md', '# Details\n')

  const result = run()
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toContain('1 relative links resolved')
})

it('reports a malformed target, an encoded escape, and a reference linked only indirectly', async () => {
  await write('SKILL.md', `${header}\n[Guide](references/guide.md)\n[Bad](%GG)\n[Escape](%2e%2e/outside.md)\n`)
  await write('references/guide.md', '[Details](details.md)\n')
  await write('references/details.md', '# Details\n')

  const result = run()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain(`${skillPath}/SKILL.md: link target is not valid percent-encoding: %GG`)
  expect(result.stderr).toContain('link target escapes the skill directory: %2e%2e/outside.md')
  expect(result.stderr).toContain('reference is not linked here: references/details.md')
  expect(result.stderr).not.toContain('reference is not linked here: references/guide.md')
})

it('counts normalized Markdown at the exact budget but excludes executable payloads', async () => {
  const limit = 7850
  const contents = header.padEnd(limit, 'a')
  await write('SKILL.md', contents.replaceAll('\n', '\r\n'))
  await write('script.sh', 'x'.repeat(limit + 1))
  const atLimit = run()
  expect(atLimit.status, atLimit.stderr).toBe(0)
  expect(atLimit.stdout).toContain('example 7850/7850')

  await write('SKILL.md', `${contents}a`)
  const overLimit = run()
  expect(overLimit.status).toBe(1)
  expect(overLimit.stderr).toContain('7851 characters of prompt text')
})
