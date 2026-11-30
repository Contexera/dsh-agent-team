import type { AgentTeamClientMemberStatus, AgentTeamMemberId } from '@contexera/dsh-agent-team/types'
import { resolveBodyMentions, scanBodyHandles } from '@contexera/dsh-agent-team/mentions'

interface MentionSegment {
  readonly text: string
  readonly mention: boolean
  readonly name?: string
}

/**
 * The Human's durable Member id. It is the ledger's own identity for the
 * reader (`AGENT_TEAM_HUMAN_MEMBER_ID` on the Host), spelled here because a
 * client package must not import a Host package. The same literal is already
 * the reference for the historic handle below and for draft mention
 * resolution, so there is one spelling in this package, not three.
 */
export const HUMAN_MEMBER_ID = 'member:human' as AgentTeamMemberId

export const HUMAN_HISTORIC_HANDLE = 'human'

/** Every handle that addresses the Human reader, so the mention scan and chips agree on who the reader is. */
function humanMentionHandle(humanName: string): MentionHandle {
  return humanName.toLowerCase() === HUMAN_HISTORIC_HANDLE ? humanName : { name: humanName, also: [HUMAN_HISTORIC_HANDLE] }
}

/**
 * Whether one Message's body itself spells a handle of the reader: the same
 * shared scan the mention chips render by, so the card's "mentioned you" says
 * what the words say. This is deliberately not the delivery set — a Thread
 * delivers to its Human without ever naming them, and a delivery is not a
 * mention, so a delivery-based answer would light the card on Messages that
 * never addressed the reader.
 *
 * The question is about the reader and nobody else, so the scan runs over the
 * reader's own handles rather than over the Message's mentioned Members: naming
 * someone else is the one thing that must never raise this. An unknown reader
 * is named by nothing.
 */
export function bodyMentionsHuman(body: string, humanName: string | undefined): boolean {
  if (humanName === undefined) return false
  return scanBodyHandles(body, mentionHandlesOf(humanMentionHandle(humanName)).handles).length > 0
}

/**
 * One mentioned Member as a Message renders them: the display name the seat
 * prints, plus every older handle that still addresses the same person. A
 * rename must not orphan the mentions written before it — the bodies say
 * `@human`, the roster says the new name, and both are the Human.
 */
export type MentionHandle = string | { readonly name: string; readonly also: readonly string[] }

function mentionHandlesOf(mention: MentionHandle): { name: string; handles: readonly string[] } {
  return typeof mention === 'string' ? { name: mention, handles: [mention] } : { name: mention.name, handles: [mention.name, ...mention.also] }
}

export function mentionNameOf(mention: MentionHandle): string {
  return typeof mention === 'string' ? mention : mention.name
}

/**
 * Locate one Message's delivered mention names inside its literal body. Matching
 * is the shared Host delivery scan — an authored `@`, case-insensitive on Unicode
 * word boundaries, longest handle first, code quoted rather than called — so a chip
 * never lands where delivery would not reach. A chip names the person by their
 * current name, the way member refs do: a body that wrote an older handle of a
 * renamed Human chips as the name they answer to today. A person whose entry
 * matched through any of their handles counts as matched, so the fallback row
 * never repeats someone already chipped inline; names absent from the body come
 * back unmatched so the consumer can append them as a fallback chip row.
 */
export function splitMentionNames(text: string, mentions: readonly MentionHandle[]): { segments: MentionSegment[]; unmatched: readonly string[] } {
  if (mentions.length === 0) return { segments: [{ text, mention: false }], unmatched: [] }
  const entries = mentions.map(mentionHandlesOf)
  const segments: MentionSegment[] = []
  const matched = new Set<string>()
  let cursor = 0
  for (const match of scanBodyHandles(text, entries.flatMap(entry => entry.handles))) {
    if (match.start > cursor) segments.push({ text: text.slice(cursor, match.start), mention: false })
    const handle = match.handle.toLowerCase()
    const owner = entries.find(entry => entry.handles.some(candidate => candidate.toLowerCase() === handle))
    // The scan hands back the entry's own spelling; only an entry matched
    // through another handle prints the name it answers to today.
    const printed = owner === undefined || owner.name.toLowerCase() === handle ? match.handle : owner.name
    segments.push({ text: `@${printed}`, mention: true, name: printed })
    if (owner !== undefined) matched.add(owner.name.toLowerCase())
    cursor = match.end
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), mention: false })
  return { segments, unmatched: entries.map(entry => entry.name).filter(name => !matched.has(name.toLowerCase())) }
}

/** Uses the shared delivery scan so the composer agrees with the Host on what a draft mentions. */
export function containsMention(body: string, handle: string): boolean {
  return scanBodyHandles(body, [handle]).length > 0
}

/**
* Member ids a draft notifies by text alone, previewing the Host's body mention resolution.
* A written handle counts whenever its Member can still take a Message (offline included).
* Preview-only: the body is the sole delivery authority, so this is exactly what the Host derives.
*/
export function mentionedMemberIds(body: string, members: readonly AgentTeamClientMemberStatus[]): readonly AgentTeamMemberId[] {
  const candidates = members
    .filter(status => status.member.state !== 'inactive' && status.member.state !== 'archived')
    .map(status => ({ memberId: status.member.memberId, handle: status.member.handle }))
  // The draft's author is the Human reader, and a Message never mentions its
  // own author: resolving with that sender drops a self-call exactly where
  // delivery would.
  return resolveBodyMentions(body, candidates, HUMAN_MEMBER_ID).memberIds
}

/**
* Canonical chip handles for one Message's structured mention refs. The Human is not in
* `members()`, so the caller passes their profile name; the historic `human` alias keeps
* pre-rename bodies chipping inline.
*/
export function mentionNamesOf(
  mentions: readonly AgentTeamMemberId[],
  handles: ReadonlyMap<AgentTeamMemberId, string>,
  humanName: string,
): MentionHandle[] {
  return mentions
    .map((memberId): MentionHandle | undefined => memberId === HUMAN_MEMBER_ID
      ? humanMentionHandle(humanName)
      : handles.get(memberId))
    .filter((name): name is MentionHandle => name !== undefined)
}

/**
* Mention names still worth a trailing chip: not the reader (chipped in place or unnamed),
* and not an author the quote line already names. An unresolved quote names nobody.
*/
export function unshownMentionNames(
  names: readonly string[],
  readerName: string | undefined,
  quoteAuthor: string | undefined,
): readonly string[] {
  return names.filter(name => name !== readerName && name !== quoteAuthor)
}
