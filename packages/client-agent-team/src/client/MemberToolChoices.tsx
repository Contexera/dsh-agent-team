import { useState } from 'react'
import type { AgentTeamExtraToolGrantView } from '@contexera/dsh-agent-team/types'
import { Input } from '@deepseek-ai/dsh-client-ui-primitives'
import { grantAvailabilityLabel } from './extra-tool-grants.ts'
import type { TeamSidebarProps } from './slots.ts'
import css from './create.module.css'

/** Search changes only the visible rows. Saving always uses the whole selection. */
export function MemberToolChoices({ grants, selected, subscribed, pending, disabled, toggle, t }: {
  grants: readonly AgentTeamExtraToolGrantView[]
  selected: readonly string[]
  subscribed?: ReadonlySet<string>
  pending?: ReadonlySet<string>
  disabled: boolean
  toggle: (id: string) => void
  t: TeamSidebarProps['t']
}) {
  const [query, setQuery] = useState('')
  const needle = query.trim().toLocaleLowerCase()
  const matches = grants.filter(grant => [grant.name, grant.rawName, grant.serverName]
    .some(value => value?.toLocaleLowerCase().includes(needle)))
  const personal = matches.filter(grant => grant.source === 'pool-member')
  const shared = matches.filter(grant => grant.source !== 'pool-member')
  return (
    <div className={css.toolChoices}>
      {(grants.length > 6 || query !== '') && (
        <Input type="search" aria-label={t('memberToolSearch')} placeholder={t('memberToolSearch')}
          value={query} onChange={event => { setQuery(event.target.value) }}
          onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }} />
      )}
      {matches.length === 0 && <p className={css.notice} role="status">{t('extraToolsNoMatches')}</p>}
      {([personal, shared] as const).map((items, index) => {
        if (items.length === 0) return null
        const readOnly = index === 1
        const heading = readOnly ? t('memberExtraToolsSharedReadOnly') : t('memberExtraToolsPersonalHeading')
        return (
          <div key={heading}>
            <div className={css.toolHeading}>{heading} · {items.length}</div>
            <ul className={css.toolList} aria-label={heading}>
              {items.map(grant => {
                const id = grant.grantId
                const fromService = id !== undefined && subscribed?.has(id)
                const labels = [
                  grant.serverName,
                  fromService && t('memberExtraToolsViaService'),
                  id && pending?.has(id) && t('memberExtraToolsPendingBadge'),
                  grantAvailabilityLabel(grant, t),
                ].filter(Boolean)
                return (
                  <li key={grant.name}>
                    <label className={css.toolChoice}>
                      <input type="checkbox" aria-label={[grant.rawName ?? grant.name, ...labels].join(' · ')}
                        checked={readOnly || !!fromService || (id !== undefined && selected.includes(id))}
                        disabled={disabled || readOnly || fromService || id === undefined}
                        onChange={() => { if (id !== undefined) toggle(id) }} />
                      <code title={grant.name}>{grant.rawName ?? grant.name}</code>
                      {labels.length > 0 && <span>{labels.join(' · ')}</span>}
                    </label>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </div>
  )
}
