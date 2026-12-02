import { relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repositoryRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))

export function rootFromFlag(args) {
  const index = args.indexOf('--root')
  return index === -1 ? repositoryRoot : resolve(args[index + 1] ?? '.')
}

export const displayPath = (root, file) => relative(root, file).replaceAll('\\', '/')
