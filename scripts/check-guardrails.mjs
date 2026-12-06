/**
 * Architectural guardrail check for Agent Experience (AX).
 *
 * Replaces prose rules that used to live only in `AGENTS.md` with deterministic,
 * sub-second static checks whose error messages explain both why the rule exists
 * and the exact fix (Error-Message-as-Prompt):
 *
 *   1. explicit-local-import-extension — every relative import in `packages/*\/src`
 *      carries an explicit extension (`.ts`/`.tsx`/asset).
 *   2. client-slot-register-inside-inject — every `slots.register(...)` in Client
 *      source runs inside a `slots.inject(...)` callback.
 *   3. client-no-directory-flow-redeclaration — Client source never declares,
 *      registers, or injects `sidebar.workspaces.directoryFlow`.
 *   4. client-no-host-authority-imports — Client source never imports Host-only
 *      subpaths (`/host`, `/sqlite-backend`, `/invariant`, `/webhook`, `/tools`, `/typert`).
 *   5. cordis-preset-isolation — `cordis.patch.yml` mounts `@contexera/dsh-agent-team/tools`
 *      only inside an `isolate: { agentPresets: true }` group and only under
 *      `team-member` or `team-manager` with an explicit `only` allowlist.
 *   6. agents-md-budget — `AGENTS.md` files stay inside their reviewed byte budgets
 *      so always-on context cannot silently re-bloat.
 *
 * Runs standalone (no Harness checkout): `npm run check:guardrails` (also in `npm test` and CI).
 * Pass `--root <dir>` to check an isolated fixture tree.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { parse as parseYaml } from 'yaml'
import { displayPath, rootFromFlag } from './gate-paths.mjs'

const root = rootFromFlag(process.argv.slice(2))

const SOURCE_PATTERN = /\.(m|c)?tsx?$/
const IGNORED_DIRS = new Set(['node_modules', 'lib', 'dist'])
const ALLOWED_LOCAL_EXT = /\.(?:[mc]?tsx?|[mc]?js|css|json|svg|png|jpe?g|webp|yml|yaml)$/i

const HOST_ONLY_SUBPATHS = new Set([
  '@contexera/dsh-agent-team/host',
  '@contexera/dsh-agent-team/sqlite-backend',
  '@contexera/dsh-agent-team/invariant',
  '@contexera/dsh-agent-team/webhook',
  '@contexera/dsh-agent-team/webhook-ingress',
  '@contexera/dsh-agent-team/tools',
  '@contexera/dsh-agent-team/typert',
])

const ALLOWED_TOOL_PRESETS = new Set(['team-member', 'team-manager'])

// Reviewed UTF-8 byte ceilings for always-on and subtree AGENTS.md files.
// Lower these when condensing; raising one is a deliberate decision.
export const AGENTS_MD_BYTE_BUDGETS = {
  'AGENTS.md': 3400,
  'docs/AGENTS.md': 7000,
  '.scratch/AGENTS.md': 11000,
}

// Whole-document UTF-8 byte ceilings for condensed reference docs so they
// cannot silently re-inflate while staying under per-block ceilings.
export const DOC_BYTE_BUDGETS = {
  'docs/architecture/host-authority.md': 26000,
  'docs/architecture/host-authority.zh.md': 24000,
  'docs/architecture/tools-and-preset.md': 8500,
  'docs/architecture/tools-and-preset.zh.md': 8000,
  'docs/frontend-design/components.md': 13000,
  'docs/frontend-design/components.zh.md': 12500,
  'docs/team-collaboration/tools.md': 12500,
  'docs/team-collaboration/tools.zh.md': 12000,
}

const failures = []
const fail = (rule, location, message) => {
  failures.push(`[${rule}] ${location}: ${message}`)
}

function listSourceFiles(directory) {
  if (!existsSync(directory)) return []
  const found = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name)
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) found.push(...listSourceFiles(full))
    } else if (entry.isFile() && SOURCE_PATTERN.test(entry.name)) {
      found.push(full)
    }
  }
  return found
}

function lineNumber(sourceFile, node) {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
}

function scriptKindFor(filePath) {
  if (filePath.endsWith('.tsx')) return ts.ScriptKind.TSX
  if (filePath.endsWith('.jsx')) return ts.ScriptKind.JSX
  return ts.ScriptKind.TS
}

function isSlotsCall(node, methodName) {
  if (!ts.isCallExpression(node)) return false
  const expr = node.expression
  if (!ts.isPropertyAccessExpression(expr) || expr.name.text !== methodName) return false
  const receiver = expr.expression
  if (ts.isIdentifier(receiver) && receiver.text === 'slots') return true
  if (ts.isPropertyAccessExpression(receiver) && receiver.name.text === 'slots') return true
  return false
}

function checkModuleSpecifier(filePath, sourceFile, node, specifier, isClientFile) {
  const loc = `${displayPath(root, filePath)}:${lineNumber(sourceFile, node)}`
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    if (!ALLOWED_LOCAL_EXT.test(specifier)) {
      fail(
        'explicit-local-import-extension',
        loc,
        `Relative import '${specifier}' omits an explicit extension. Add '.ts' or '.tsx' (ESM + rewriteRelativeImportExtensions requires explicit local extensions).`,
      )
    }
  }
  if (isClientFile && HOST_ONLY_SUBPATHS.has(specifier)) {
    fail(
      'client-no-host-authority-imports',
      loc,
      `Client source imports Host-only subpath '${specifier}'. packages/agent-team is the sole Team authority; call Host via '@contexera/dsh-agent-team/remote' and import shared types from '@contexera/dsh-agent-team/types'.`,
    )
  }
}

function checkSourceFile(filePath, isClientFile) {
  const text = readFileSync(filePath, 'utf8')
  const sourceFile = ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest, true, scriptKindFor(filePath))

  const visit = (node, insideSlotsInject) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      checkModuleSpecifier(filePath, sourceFile, node.moduleSpecifier, node.moduleSpecifier.text, isClientFile)
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      checkModuleSpecifier(filePath, sourceFile, node.moduleSpecifier, node.moduleSpecifier.text, isClientFile)
    } else if (
      ts.isCallExpression(node)
      && node.expression.kind === ts.SyntaxKind.ImportKeyword
      && node.arguments.length > 0
      && ts.isStringLiteral(node.arguments[0])
    ) {
      checkModuleSpecifier(filePath, sourceFile, node.arguments[0], node.arguments[0].text, isClientFile)
    }

    if (isClientFile) {
      if (isSlotsCall(node, 'register') && !insideSlotsInject) {
        fail(
          'client-slot-register-inside-inject',
          `${displayPath(root, filePath)}:${lineNumber(sourceFile, node)}`,
          `Bare slots.register() outside slots.inject(). dsh.client.inject is not an activation-order guarantee — wrap registration in ctx.slots.inject(slotName, () => ctx.slots.register(...)).`,
        )
      }

      if (ts.isStringLiteral(node) && node.text === 'sidebar.workspaces.directoryFlow') {
        fail(
          'client-no-directory-flow-redeclaration',
          `${displayPath(root, filePath)}:${lineNumber(sourceFile, node)}`,
          `Client source references 'sidebar.workspaces.directoryFlow'. Never redeclare or inject it from the Team workspace shadow: Harness SlotCore rejects live duplicate child declarations regardless of priority.`,
        )
      }
    }

    const nextInsideInject = insideSlotsInject || (isClientFile && isSlotsCall(node, 'inject'))
    ts.forEachChild(node, child => visit(child, nextInsideInject))
  }

  visit(sourceFile, false)
}

function checkCordisPresetIsolation() {
  const patchPath = join(root, 'cordis.patch.yml')
  if (!existsSync(patchPath)) return 0
  const raw = readFileSync(patchPath, 'utf8')
  let parsed
  try {
    parsed = parseYaml(raw, {
      customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: value => value }],
    })
  } catch (error) {
    fail('cordis-preset-isolation', 'cordis.patch.yml', `Failed to parse YAML: ${error.message}`)
    return 0
  }

  let toolMounts = 0
  const walkEntries = (entries, context) => {
    if (!Array.isArray(entries)) return
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue
      if (Array.isArray(entry.insert)) {
        walkEntries(entry.insert, context)
        continue
      }

      const name = typeof entry.name === 'string' ? entry.name : ''
      const isIsolatedGroup = context.isolatedPresets || Boolean(entry.isolate?.agentPresets === true)
      const presetId = name === '@deepseek-ai/dsh-agent-preset' && typeof entry.config?.id === 'string'
        ? entry.config.id
        : context.presetId

      if (name === '@contexera/dsh-agent-team/tools') {
        toolMounts += 1
        const only = entry.config?.only
        if (!context.isolatedPresets || !context.presetId || !ALLOWED_TOOL_PRESETS.has(context.presetId)) {
          fail(
            'cordis-preset-isolation',
            'cordis.patch.yml',
            `'@contexera/dsh-agent-team/tools' mounted outside isolated 'team-member'/'team-manager' presets (isolated=${context.isolatedPresets}, preset=${context.presetId ?? 'none'}). Never expose model-facing Team tools to ordinary Sessions.`,
          )
        } else if (!Array.isArray(only) || only.length === 0) {
          fail(
            'cordis-preset-isolation',
            'cordis.patch.yml',
            `'@contexera/dsh-agent-team/tools' in preset '${context.presetId}' must declare an explicit non-empty 'only' list so hidden tools are never leaked to the model schema.`,
          )
        }
      }

      if (Array.isArray(entry.config)) {
        walkEntries(entry.config, { isolatedPresets: isIsolatedGroup, presetId })
      } else if (entry.config && typeof entry.config === 'object' && Array.isArray(entry.config.plugins)) {
        walkEntries(entry.config.plugins, { isolatedPresets: isIsolatedGroup, presetId })
      }
    }
  }

  walkEntries(Array.isArray(parsed) ? parsed : [parsed], { isolatedPresets: false, presetId: null })
  return toolMounts
}

function checkAgentsMdBudgets() {
  let checked = 0
  for (const [relPath, budget] of Object.entries(AGENTS_MD_BYTE_BUDGETS)) {
    const full = join(root, relPath)
    if (!existsSync(full)) continue
    checked += 1
    const bytes = statSync(full).size
    if (bytes > budget) {
      fail(
        'agents-md-budget',
        relPath,
        `Exceeds context budget (${bytes} > ${budget} bytes). Move enforceable rules into scripts/check-guardrails.mjs or tests instead of growing always-on prose.`,
      )
    }
  }
  return checked
}

function checkDocByteBudgets() {
  let checked = 0
  for (const [relPath, budget] of Object.entries(DOC_BYTE_BUDGETS)) {
    const full = join(root, relPath)
    if (!existsSync(full)) continue
    checked += 1
    const bytes = statSync(full).size
    if (bytes > budget) {
      fail(
        'doc-byte-budget',
        relPath,
        `Exceeds whole-document budget (${bytes} > ${budget} bytes). Keep contracts concise and point at source/tests instead of narrating implementation details.`,
      )
    }
  }
  return checked
}

const packagesRoot = join(root, 'packages')
let scannedFiles = 0
if (existsSync(packagesRoot)) {
  for (const pkg of readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!pkg.isDirectory()) continue
    const srcDir = join(packagesRoot, pkg.name, 'src')
    const isClient = pkg.name === 'client-agent-team'
    for (const file of listSourceFiles(srcDir)) {
      scannedFiles += 1
      checkSourceFile(file, isClient)
    }
  }
}

const toolMounts = checkCordisPresetIsolation()
const budgetedDocs = checkAgentsMdBudgets()
const budgetedRefs = checkDocByteBudgets()

if (failures.length > 0) {
  console.error(`Guardrail check failed (${failures.length} violation(s)):`)
  for (const line of failures) console.error(`  - ${line}`)
  process.exit(1)
}

console.log(
  `Guardrail check OK: ${scannedFiles} source file(s) scanned, ${toolMounts} isolated tool preset mount(s) verified, ${budgetedDocs} AGENTS.md and ${budgetedRefs} reference doc budget(s) within ceiling.`,
)
