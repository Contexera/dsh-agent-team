import type { AgentTeamActivity, AgentTeamClaim, AgentTeamMemberId, AgentTeamWorkerRef, AgentTeamWorkerStateView } from '@contexera/dsh-agent-team/types'
import type { TeamConversationProps } from './slots.ts'
import { workerEngineName } from './worker-copy.ts'

/**
 * One Activity row's sentence. A Worker start carries no state of its own, so
 * its word comes from the read's `workerStates`, never from the fact.
 */
export function formatActivity(activity: AgentTeamActivity, options: {
  readonly t: TeamConversationProps['t']
  readonly actorName: (memberId: AgentTeamMemberId) => string
  readonly claims: readonly AgentTeamClaim[]
  readonly workerStates?: ReadonlyMap<AgentTeamWorkerRef, AgentTeamWorkerStateView> | undefined
}): string {
  const actor = options.actorName(activity.actor)
  if (activity.kind === 'worker_started') {
    const engine = workerEngineName(options.t, activity.engine)
    const run = options.workerStates?.get(activity.workerRef)
    if (run?.unconfirmed === true) return options.t('activityWorkerStartedUnconfirmed', { actor, engine })
    if (run?.stopping === true) return options.t('activityWorkerStartedStopping', { actor, engine })
    return run?.state === 'running'
      ? options.t('activityWorkerStartedRunning', { actor, engine })
      : options.t('activityWorkerStarted', { actor, engine })
  }
  if (activity.kind === 'worker_settled') {
    const engine = workerEngineName(options.t, activity.engine)
    const reason = activity.reason
    if (activity.state === 'completed') return options.t('activityWorkerSettledCompleted', { actor, engine })
    if (activity.state === 'stopped') {
      return reason === undefined
        ? options.t('activityWorkerSettledStopped', { actor, engine })
        : options.t('activityWorkerSettledStoppedWithReason', { actor, engine, reason })
    }
    return reason === undefined
      ? options.t('activityWorkerSettledFailed', { actor, engine })
      : options.t('activityWorkerSettledFailedWithReason', { actor, engine, reason })
  }
  if (activity.kind === 'accept') {
    return activity.completedClaimRefs !== undefined && activity.completedClaimRefs.length > 0
      ? options.t('activityAcceptedWithClaims', { actor, count: activity.completedClaimRefs.length })
      : options.t('activityAccepted', { actor })
  }
  if (activity.kind === 'promote') return options.t('activityPromoted', { actor })
  if (activity.kind === 'transfer') return options.t('activityTransferred', {
    actor,
    from: options.actorName(activity.from ?? activity.actor),
    to: options.actorName(activity.to ?? activity.actor),
  })
  if (activity.kind === 'close') return options.t('activityClosed', { actor })
  if (activity.kind === 'reopen') return options.t('activityReopened', { actor })
  const direction = 'claimRef' in activity
    ? options.claims.find(claim => claim.claimRef === activity.claimRef)?.direction ?? options.t('claims')
    : options.t('claims')
  if (activity.kind === 'claim') return options.t('activityClaimed', { actor, direction })
  if (activity.kind === 'done') return options.t('activityClaimDone', { actor, direction })
  if (activity.kind === 'release') return options.t('activityClaimReleased', { actor, direction })
  if (activity.kind === 'claims_released') return options.t('activityClaimsReleased', { actor, count: activity.claimRefs.length })
  throw new Error(`unknown Team Activity kind: ${(activity as { kind: string }).kind}`)
}
