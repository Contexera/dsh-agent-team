import { describe, expect, it } from 'vitest'
import type { AgentTeamClientMemberStatus, AgentTeamMemberId } from '@contexera/dsh-agent-team/types'
import { AGENT_TEAM_HUMAN_HANDLE } from '@contexera/dsh-agent-team/host'
import { MENTION_BODY_FIXTURE } from '../../agent-team/tests/fixtures/mention-bodies.ts'
import { bodyMentionsHuman, containsMention, HUMAN_HISTORIC_HANDLE, HUMAN_MEMBER_ID, mentionNamesOf, mentionedMemberIds, splitMentionNames } from '../src/client/message-mentions.ts'

/** One Client roster row: the fields the mention preview reads — handle, state, presence. */
function memberStatus(memberId: string, handle: string, extra: { readonly presence?: 'available' | 'working' | 'error' | 'unavailable'; readonly state?: 'enabled' | 'suspended' | 'inactive' | 'archived' } = {}): AgentTeamClientMemberStatus {
  return {
    member: { memberId, handle, state: extra.state ?? 'enabled' },
    availability: 'active',
    presence: extra.presence ?? 'available',
  } as unknown as AgentTeamClientMemberStatus
}

describe('Message mentions', () => {
  it('splits only authored @mentions, never bare names', () => {
    const bare = splitMentionNames('@builder please review human', ['builder', 'Human'])
    expect(bare.segments).toEqual([
      { text: '@builder', mention: true, name: 'builder' },
      { text: ' please review human', mention: false },
    ])
    // A name without its '@' is prose even when the roster carries it: the Host
    // would not deliver there, so no chip lands there either. The undelivered
    // name stays available for the trailing fallback row.
    expect(bare.unmatched).toEqual(['Human'])
    // Unmentioned names stay plain even when the body spells them out.
    expect(splitMentionNames('builder and @stranger', ['lead']).segments).toEqual([
      { text: 'builder and @stranger', mention: false },
    ])
    // Email addresses never match; word boundaries hold.
    expect(splitMentionNames('mail me at a@builder.com', ['builder']).segments).toEqual([
      { text: 'mail me at a@builder.com', mention: false },
    ])
    // A mentioned name absent from the body comes back unmatched.
    const absent = splitMentionNames('no names here', ['builder'])
    expect(absent.segments).toEqual([{ text: 'no names here', mention: false }])
    expect(absent.unmatched).toEqual(['builder'])
    // Longer names win over their prefixes at the same position.
    const nested = splitMentionNames('ping @builder2', ['build', 'builder2'])
    expect(nested.segments).toEqual([
      { text: 'ping ', mention: false },
      { text: '@builder2', mention: true, name: 'builder2' },
    ])
    // Code is quoted, never called — not even with the '@' written.
    expect(splitMentionNames('quote `@builder` then call @lead', ['builder', 'lead']).segments).toEqual([
      { text: 'quote `@builder` then call ', mention: false },
      { text: '@lead', mention: true, name: 'lead' },
    ])
  })

  it('chips and previews exactly what the shared Host scan delivers', () => {
    // The Host spec reads the same fixture through delivery resolution: every
    // nasty body must come back with the same handle set and marker on both sides.
    for (const { body, handles } of MENTION_BODY_FIXTURE.cases) {
      const chipped = splitMentionNames(body, MENTION_BODY_FIXTURE.roster).segments
        .filter(segment => segment.mention)
        .map(segment => segment.name ?? '')
    // Chips render per occurrence while delivery resolves a set: dedupe the
    // chip side before comparing with the Host's delivered handle set.
      expect([...new Set(chipped)].sort()).toEqual([...handles].sort())
    }
  })

  it('maps mention refs to canonical handles through the member table', () => {
    const handles = new Map([['member:1' as AgentTeamMemberId, 'builder'], ['member:2' as AgentTeamMemberId, 'lead']])
    expect(mentionNamesOf(['member:2' as AgentTeamMemberId, 'member:1' as AgentTeamMemberId, 'member:gone' as AgentTeamMemberId], handles, 'Human')).toEqual(['lead', 'builder'])
  })

  it('names the Human mention from the profile when the Agent roster omits it', () => {
    const handles = new Map([['member:builder' as AgentTeamMemberId, 'builder']])
    expect(mentionNamesOf(['member:human' as AgentTeamMemberId, 'member:builder' as AgentTeamMemberId], handles, 'human')).toEqual(['human', 'builder'])
  })

  it('keeps the historic handle on a renamed Human mention', () => {
    const handles = new Map([['member:builder' as AgentTeamMemberId, 'builder']])
    expect(mentionNamesOf(['member:human' as AgentTeamMemberId, 'member:builder' as AgentTeamMemberId], handles, 'Ada'))
      .toEqual([{ name: 'Ada', also: ['human'] }, 'builder'])
    // The Host owns that string; the two halves must agree on it.
    expect(HUMAN_HISTORIC_HANDLE).toBe(AGENT_TEAM_HUMAN_HANDLE)
  })

  it('chips a mention written with the historic handle under the renamed Human', () => {
    const human = { name: 'Ada', also: [HUMAN_HISTORIC_HANDLE] }
    // Whatever handle the body authored, the chip names the person as they are
    // called today — the same rule member refs follow. The body itself is not
    // rewritten anywhere the match did not land.
    const chipText = (body: string): readonly string[] =>
      splitMentionNames(body, [human, 'builder']).segments.filter(segment => segment.mention).map(segment => segment.text)
    expect(chipText('请看 @human 这条')).toEqual(['@Ada'])
    expect(chipText('请看 @Human 这条')).toEqual(['@Ada'])
    expect(chipText('请看 @Ada 这条')).toEqual(['@Ada'])
    for (const body of ['请看 @human 这条', '请看 @Human 这条', '请看 @Ada 这条']) {
      expect(splitMentionNames(body, [human]).unmatched).toEqual([])
    }
    // An Agent's chip keeps the canonical spelling the roster carries, which is
    // what it always did; only the Human's older handle resolves onto the name.
    expect(chipText('@Builder 请看')).toEqual(['@builder'])
    // One person, one chip: a body hitting the alias never also lands in the
    // trailing fallback row under the current name.
    expect(splitMentionNames('@human 和 @builder', [human, 'builder']).unmatched).toEqual([])
    expect(splitMentionNames('@builder 只看这个', [human, 'builder']).unmatched).toEqual(['Ada'])
  })

  it('reads one handle only when the draft writes it as an authored mention', () => {
    expect(containsMention('请 @builder 看一下', 'builder')).toBe(true)
    // Boundaries and the literal '@' hold in both directions: a longer handle
    // is a different name, and an email is not a mention.
    expect(containsMention('@builder2 请看看', 'builder')).toBe(false)
    expect(containsMention('mail a@builder.com', 'builder')).toBe(false)
    expect(containsMention('builder please review', 'builder')).toBe(false)
    expect(containsMention('请 @Builder 看一下', 'builder')).toBe(true)
    expect(containsMention('`@builder` is quoted', 'builder')).toBe(false)
    expect(containsMention('@@builder is not a call', 'builder')).toBe(false)
  })

  it('derives the notified members from a draft body, not from bare names', () => {
    const members = [memberStatus('member:builder', 'builder'), memberStatus('member:worker', 'worker')]
    expect(mentionedMemberIds('请 @builder 看一下', members)).toEqual(['member:builder'])
    // One Member is notified once however often the body repeats the handle,
    // and a longer handle is never read as its prefix.
    expect(mentionedMemberIds('@Builder 与 @builder2 与 @builder', members)).toEqual(['member:builder'])
    expect(mentionedMemberIds('builder please review', members)).toEqual([])
    expect(mentionedMemberIds('mail a@builder.com', members)).toEqual([])
    expect(mentionedMemberIds('', members)).toEqual([])
  })

  it('reads a typed @all as plain text and a written handle as its Member', () => {
    const members = [
      memberStatus('member:builder', 'builder'),
      memberStatus('member:offline', 'offline', { presence: 'unavailable' }),
      memberStatus('member:gone', 'gone', { state: 'archived' }),
    ]
    expect(mentionedMemberIds('通知 @all 一下', members)).toEqual([])
    // A written handle is a direct call: presence does not gate it, because an
    // offline Member is notified and reads the Message later. State still does.
    expect(mentionedMemberIds('@offline 在吗', members)).toEqual(['member:offline'])
    expect(mentionedMemberIds('@gone 在吗', members)).toEqual([])
  })

  it('finds the reader only when the body spells a handle of theirs', () => {
    // The client spells the Human's durable id locally because a client package
    // must not import a Host package; the handle the Host exposes is the same
    // identity, so the two spellings have to agree.
    expect(HUMAN_MEMBER_ID).toBe(`member:${AGENT_TEAM_HUMAN_HANDLE}`)
    // The question is what the words say, not who the Message was delivered to:
    // a Thread delivers to its Human without ever naming them, so a
    // delivery-based answer would chip Messages that never addressed the reader.
    expect(bodyMentionsHuman('@builder 再看一眼', 'builder')).toBe(true)
    expect(bodyMentionsHuman('再看一眼', 'builder')).toBe(false)
    expect(bodyMentionsHuman('@builders 再看一眼', 'builder')).toBe(false)
    expect(bodyMentionsHuman('@builder', undefined)).toBe(false)
    // The scan is about the reader and nobody else. Naming another Member is the
    // one thing that must never raise this: a Message that calls someone else is
    // not about the person reading it, and the same answer decides where opening
    // the Thread lands.
    expect(bodyMentionsHuman('@builder 看这里', 'Iris')).toBe(false)
    expect(bodyMentionsHuman('@builder 和 @lead 都看这里', 'Iris')).toBe(false)
    // A body written before the reader renamed themselves still addresses them.
    expect(bodyMentionsHuman('@human 看这里', 'Iris')).toBe(true)
    expect(bodyMentionsHuman('Iris 看一下', 'Iris')).toBe(false)
    expect(bodyMentionsHuman('@human 看这里', 'human')).toBe(true)
    expect(bodyMentionsHuman('@Iris 看这里', 'human')).toBe(false)
  })
})
