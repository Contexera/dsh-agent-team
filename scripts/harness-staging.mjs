import { spawn } from 'node:child_process'

// Staged templates are TypeScript source written into the Harness checkout;
// substituted paths land inside single-quoted string literals.
export const quoteLiteral = value => value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")

export const renderTemplate = (source, replacements) =>
  Object.entries(replacements).reduce((text, [placeholder, value]) => text.replaceAll(placeholder, quoteLiteral(value)), source)

export function spawnInherited(command, args, { cwd, env = {} }) {
  const options = { cwd, stdio: 'inherit', env: { ...process.env, ...env } }
  // Windows: bare-name corepack spawns hit .cmd ENOENT/EINVAL, so go through the shell.
  return process.platform === 'win32'
    ? spawn(`${command} ${args.join(' ')}`, { ...options, shell: true })
    : spawn(command, args, options)
}

export function waitForExit(child, label, accept = code => code === 0) {
  return new Promise((resolveExit, reject) => {
    child.once('error', reject)
    child.once('exit', code => accept(code) ? resolveExit() : reject(new Error(`${label} exited with ${code}`)))
  })
}
