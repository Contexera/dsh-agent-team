import { useEffect, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { AgentTeamMemberId, AgentTeamMemberImpact } from '@contexera/dsh-agent-team/types'
import type { TeamSidebarProps } from './slots.ts'
import type { TeamWorkspaceChoice } from './TeamWorkspaceSelector.tsx'
import css from './create.module.css'

/** A fresh, advisory read on opening a change surface. Never reuse a roster snapshot for delivery decisions. */
export function TeamMemberImpactNotice({ memberId, loadMemberImpact, workspaces, workspaceId, t }: {
  readonly memberId: AgentTeamMemberId
  readonly loadMemberImpact: TeamSidebarProps['loadMemberImpact']
  readonly workspaces: readonly TeamWorkspaceChoice[]
  /** Omitted for a global archive. */
  readonly workspaceId: WorkspaceId | undefined
  readonly t: TeamSidebarProps['t']
}) {
  const [impact, setImpact] = useState<AgentTeamMemberImpact | 'failed'>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    setImpact(undefined)
    void loadMemberImpact({ memberId }).then(result => {
      if (current) setImpact(result.ok ? result.value : 'failed')
    }).catch(() => { if (current) setImpact('failed') })
    return () => { current = false }
  }, [memberId, loadMemberImpact, attempt])

  if (impact === undefined) return <p className={css.notice} role="status">{t('impactChecking')}</p>
  if (impact === 'failed') return <div className={css.notice} role="status">
    {t('impactFailed')} <Button type="button" size="sm" onClick={() => { setAttempt(n => n + 1) }}>{t('retry')}</Button>
  </div>
  const affected = impact.projects.filter(project => workspaceId === undefined || workspaceId === project.workspaceId)
  if (!affected.length) return null
  return <section className={css.memberImpact} data-member-impact="" aria-live="polite">
    <strong>{t(workspaceId === undefined ? 'impactArchive' : 'impactLeave')}</strong>
    {affected.map(project => {
      const workspace = workspaces.find(item => item.workspaceId === project.workspaceId)?.title || project.workspaceId
      const name = `${workspace} · ${project.projectName}`
      return <div key={project.projectRef}>
        <p>{project.lastOwner ? t(impact.suspended ? 'impactSuspendedOwner' : 'impactOwner', { project: name }) : name}</p>
        {project.returningTaskNumbers.length > 0 && <p>
          {t('impactReturns', { count: project.returningTaskNumbers.length })}{' '}
          {project.returningTaskNumbers.map(number => `#${number}`).join(t('nameListSeparator'))}
        </p>}
        {project.subscriptions.length > 0 && <ul>
          {project.subscriptions.map(item => <li key={item.subscriptionRef}>
            {t(item.remaining === 'none' ? 'impactNoRecipient' : item.remaining === 'human' ? 'impactOnlyHuman' : 'impactSuspended', { name: item.name })}
          </li>)}
        </ul>}
      </div>
    })}
    {affected.some(project => project.subscriptions.length > 0) && <span>{t('impactNoReassignment')}</span>}
  </section>
}
