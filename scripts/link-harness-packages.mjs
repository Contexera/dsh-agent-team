// TypeScript facades aren't enough: Harness preset discovery also resolves
// installed plugins on disk by walking up from the preset's composition base.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmdirSync, symlinkSync, unlinkSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { harnessDir } from './harness-dir.mjs'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packagesRoot = join(harnessDir, 'packages')

let linked = 0

const removeStaleLink = target => {
  if (existsSync(target)) return
  // A dangling link looks absent to existsSync, but blocks symlink creation.
  if (lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink() !== true) return
  if (process.platform === 'win32') rmdirSync(target)
  else unlinkSync(target)
}

const linkDirectory = (target, source) => {
  if (existsSync(target)) return
  removeStaleLink(target)
  // Windows junctions don't require symlink privileges.
  symlinkSync(relative(dirname(target), source), target, process.platform === 'win32' ? 'junction' : 'dir')
  linked += 1
}

const childDirectories = parent => readdirSync(parent, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => join(parent, entry.name))

const linkPackagesUnder = parent => {
  for (const packageDir of childDirectories(parent)) {
    const manifestPath = join(packageDir, 'package.json')
    if (!existsSync(manifestPath)) continue
    let name
    try { name = JSON.parse(readFileSync(manifestPath, 'utf8')).name } catch { continue }
    const scope = /^(@[^/]+)\//.exec(name)?.[1]
    if (scope === undefined) continue
    const scopeRoot = join(repoRoot, 'node_modules', scope)
    mkdirSync(scopeRoot, { recursive: true })
    linkDirectory(join(scopeRoot, name.slice(scope.length + 1)), packageDir)
  }
}

for (const area of childDirectories(packagesRoot)) linkPackagesUnder(area)
// Vendored packages include Cordis, which the built bundle imports at runtime.
const vendorRoot = join(harnessDir, 'vendor')
if (existsSync(vendorRoot)) linkPackagesUnder(vendorRoot)

// The bundle's own self-reference must resolve for preset rows that name it.
const selfRef = join(repoRoot, 'node_modules', '@contexera')
mkdirSync(selfRef, { recursive: true })
linkDirectory(join(selfRef, 'dsh-agent-team'), repoRoot)
console.log(`linked ${linked} sibling packages into node_modules`)
