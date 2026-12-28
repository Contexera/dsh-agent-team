import type { AgentTeamClientMemberStatus, AgentTeamInboxActor, AgentTeamMemberDiagnosticClass, AgentTeamMemberId, AgentTeamTask, AgentTeamTaskResponsibility } from '@contexera/dsh-agent-team/types'
import type { TeamKey } from './locales.ts'
import type { TeamConversationProps } from './slots.ts'
import type { TeamStateDotState } from './TeamStateDot.tsx'

export function reviewLabel(reviewer: Pick<AgentTeamInboxActor, 'memberId' | 'name'>, t: TeamConversationProps['t'], humanMemberId?: AgentTeamMemberId): string {
  if (reviewer.memberId === humanMemberId) return t('boardNeedsAcceptance')
  return t('boardReviewBy', { name: reviewer.name.replace(/^@/, '') })
}

export function taskActionLabel(responsibility: AgentTeamTaskResponsibility | undefined, t: TeamConversationProps['t']): string | undefined {
  if (!responsibility) return undefined
  switch (responsibility.nextAction) {
    case 'organize': return t('boardOrganize')
    case 'execute': return t('boardExecute')
    case 'accept': return t('boardNeedsAcceptance')
  }
  return responsibility.reviewRecipient ? reviewLabel(responsibility.reviewRecipient, t) : undefined
}

export function formatTaskStatus(status: AgentTeamTask['status'], t: TeamConversationProps['t']): string {
  return t(({
    todo: 'taskStatusTodo',
    in_progress: 'taskStatusInProgress',
    in_review: 'taskStatusInReview',
    done: 'taskStatusAccepted',
    closed: 'taskStatusClosed',
  } as const)[status])
}

const RISK_CLASS_KEYS = {
  'session-refused': ['riskClassSessionRefused', 'riskSessionRefused'],
  'session-unreadable': ['riskClassSessionUnreadable', 'riskSessionUnreadable'],
  'preset-composition': ['riskClassPresetComposition', 'riskPresetComposition'],
  'rollover': ['riskClassRollover', 'riskRollover'],
  'runtime': ['riskClassRuntime', 'riskRuntime'],
  'activation': ['riskClassActivation', 'riskActivation'],
  'capability-apply': ['riskClassCapabilityApply', 'riskCapabilityApply'],
  'model-apply': ['riskClassModelApply', 'riskModelApply'],
} as const satisfies Record<AgentTeamMemberDiagnosticClass, readonly [TeamKey, TeamKey]>

/**
 * The two localized halves of one runtime-risk statement: the class label names
 * what kind of problem this is, and the sentence key states it of the Member
 * (it keeps its `{member}` placeholder so the caller supplies the handle). The
 * Host's own diagnostic stays English and belongs in the row's title, so the
 * visible line reads in the interface language.
 */
export function formatRiskClass(
  status: Pick<AgentTeamClientMemberStatus, 'diagnostic'>,
  t: TeamConversationProps['t'],
): { readonly label: string, readonly sentenceKey: TeamKey } {
  const [labelKey, sentenceKey] = RISK_CLASS_KEYS[status.diagnostic?.class ?? 'runtime']
  return { label: t(labelKey), sentenceKey }
}

/**
 * The first sentence of a Host diagnostic: risk rows read one line, and the
 * Host writes the reason as its first sentence with recovery context after it.
 * A terminator the Host used mid-sentence becomes a full stop so the clamped
 * line reads as a sentence; the untouched text stays in the row's title.
 */
export function firstSentence(detail: string): string {
  const trimmed = detail.trim()
  const end = trimmed.search(/[.。;；]/)
  if (end === -1) return trimmed
  return trimmed[end] === '.' || trimmed[end] === '。' ? trimmed.slice(0, end + 1) : `${trimmed.slice(0, end)}.`}

/**
 * Status indicator for a Task status, the dot every Task surface renders.
 * Active states map to StateDot variants; every status renders a dot so they
 * share one shape language — todo is a hollow ring (not started), closed a
 * quiet gray dot (archived).
 */
export function taskStatusDot(status: AgentTeamTask['status']): TeamStateDotState {
  return ({ todo: 'todo', in_progress: 'ongoing', in_review: 'warning', done: 'done', closed: 'quiet' } as const)[status]
}

export function memberHue(memberId: string): number {
  let hash = 0
  for (let index = 0; index < memberId.length; index += 1) hash = (hash * 31 + memberId.charCodeAt(index)) % 360
  return hash
}

/**
 * The one place an avatar initial is derived. It counts code points, not UTF-16
 * units: `slice(0, 1)` hands a handle that opens with an astral character half a
 * surrogate pair, which renders as a replacement mark. A caller with its own
 * empty fallback supplies it — this answers only what the text starts with.
 */
export function identityInitial(text: string): string {
  return [...text.replace(/^@/, '').replace(/^member:/, '')][0]?.toUpperCase() ?? ''
}

/** One Member written the way every surface addresses them: `@handle`, with one prefix however the name was spelled. */
export function memberTag(name: string): string {
  return `@${name.replace(/^@/, '')}`
}

/** Only in review has every unreleased Claim on an open Task been delivered. */
export function claimersLabel(owners: readonly AgentTeamInboxActor[], status: AgentTeamTask['status'] | undefined, t: TeamConversationProps['t']): string {
  return t(status === 'in_review' ? 'deliveredBy' : 'claimers', { names: owners.map(owner => memberTag(owner.name)).join(', ') })
}

/** Keep the accountable's face in one place and credit their delivery there. */
export function taskClaimCredit(
  owners: readonly AgentTeamInboxActor[],
  status: AgentTeamTask['status'] | undefined,
  t: TeamConversationProps['t'],
  seated: AgentTeamMemberId | undefined,
) {
  const executors = seated === undefined ? owners : owners.filter(owner => owner.memberId !== seated)
  return {
    executors,
    ownerDelivered: status === 'in_review' && owners.length > executors.length,
    role: t(status === 'in_review' ? 'taskDeliveredRole' : 'taskClaimRole'),
    label: executors.length ? claimersLabel(executors, status, t) : '',
  }
}

/**
 * How a Task's responsibility is stated: the reader in the second person, a suspended owner as a standing, any other
 * Member by handle. The card, the board and the Thread page therefore cannot describe one Task three ways.
 */
export function accountableLabel(
  owner: Pick<AgentTeamInboxActor, 'memberId' | 'name' | 'state'>,
  humanMemberId: AgentTeamMemberId | undefined,
  t: TeamConversationProps['t'],
): string {
  if (owner.state === 'suspended') return t('taskOwnerSuspended')
  if (owner.memberId === humanMemberId) return t('taskOwnerYou')
  return t('taskOwner', { name: memberTag(owner.name) })
}

/**
 * The standing as the seat writes it: the face beside it already names the person, so the words carry only the role —
 * `负责`, the reader as `你负责`, a suspended owner as `负责 · 已暂停`. `accountableLabel` keeps the full sentence the
 * card's accessible name and the seat's own label speak, so the concise line never becomes the only description.
 */
export function accountableWord(
  owner: Pick<AgentTeamInboxActor, 'memberId' | 'state'>,
  humanMemberId: AgentTeamMemberId | undefined,
  t: TeamConversationProps['t'],
): string {
  if (owner.state === 'suspended') return t('taskOwnerRolePaused')
  if (owner.memberId === humanMemberId) return t('taskOwnerYou')
  return t('taskOwnerRole')
}
