import { useSyncExternalStore } from 'react'

/**
 * Whether this browser draws the conversation in chat style.
 *
 * The preference decides how Messages are painted — one bubble per Message instead of a
 * shared reading column — and nothing about what the Team sends, so it stays a local
 * convenience like the panel width: one browser, one choice, no Host write.
 */

const STORAGE_KEY = 'dsh.agent-team.chat-style.v1'

const listeners = new Set<() => void>()

/** The stored choice; a missing or unreadable value keeps the shipped reading column. */
function readPreference(): boolean {
  if (typeof localStorage === 'undefined') return false
  try {
    return localStorage.getItem(STORAGE_KEY) === 'on'
  } catch { return false }
}

export function isChatStyleEnabled(): boolean {
  return readPreference()
}

/** Persist the choice and wake every subscribed row; a storage refusal keeps the session's in-memory paint. */
export function setChatStyleEnabled(enabled: boolean): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off')
    } catch {}
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The live choice for a component; `false` on the server, where there is no browser storage. */
export function useChatStyle(): boolean {
  return useSyncExternalStore(subscribe, isChatStyleEnabled, () => false)
}
