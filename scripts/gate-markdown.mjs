const linkPattern = /\[[^\]]*\]\(([^)]+)\)/g

// Keep fragments separate: the docs gate checks headings, the skill gate only files.
export function* localMarkdownLinks(text) {
  for (const match of text.matchAll(linkPattern)) {
    const raw = match[1].trim().replace(/^<|>$/g, '')
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) continue
    const hash = raw.indexOf('#')
    const path = (hash === -1 ? raw : raw.slice(0, hash)).split('?', 1)[0]
    yield { path, fragment: hash === -1 ? null : raw.slice(hash + 1) }
  }
}
