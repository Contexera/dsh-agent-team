import { useEffect, useId, useRef, useState } from 'react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AgentTeamExtraToolGrantView } from '@contexera/dsh-agent-team/types'
import { grantAvailabilityLabel, isGrantUnavailable, extraToolGrantsLocked, useExtraToolGrants, type ExtraToolGrantsFace, type ExtraToolGrantsState } from './extra-tool-grants.ts'
import type { TeamSettingsProps } from './TeamSettingsSection.tsx'
import { SettingsGroup } from './SettingsGroup.tsx'
import css from './team-settings.module.css'

function grantStatus(state: ExtraToolGrantsState, t: TeamSettingsProps['t']): string | undefined {
  if (state.notice?.kind === 'conflict') return t('extraToolsConflictTitle')
  if (state.saving) return t('saving')
  if (state.notice?.kind === 'failed' || state.notice?.kind === 'rejected') return t('settingsSaveFailed')
  if (state.status === 'ready' && state.grants.some(isGrantUnavailable)) return t('extraToolsMissingSummary')
  return undefined
}

function sourceBadge(grant: AgentTeamExtraToolGrantView, t: TeamSettingsProps['t']): string {
  if (grant.source === 'pool-member') return t('extraToolsScopeMember', { count: grant.assignedMemberIds.length })
  if (grant.source === 'pool-shared') return t('extraToolsScopeShared')
  return t('extraToolsScopeLegacyShared')
}

/**
 * Host-authoritative extra tool grant pool editor.
 * Approvals default to the per-Member pool; explicit all-Member sharing and
 * shared-to-per-Member conversion are deliberate actions fenced by Host revision.
 */
export function ExtraToolGrantsSettings(props: { t: TeamSettingsProps['t']; face: ExtraToolGrantsFace }) {
  const { t, face } = props
  const state = useExtraToolGrants(face)
  const searchId = useId()
  const [retiring, setRetiring] = useState<{ serviceId: string; fence: string }>()
  const retireTrigger = useRef<HTMLButtonElement | null>(null)
  const conflictRef = useRef<HTMLDivElement | null>(null)
  const reviewRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    // Returning to settings should show the entire approval list.
    face.setSearch('')
    face.load()
  }, [face])

  const approvedNames = new Set(state.grants.map(grant => grant.name))
  const search = state.search.trim().toLocaleLowerCase()

  const locked = extraToolGrantsLocked(state)
  const memberById = new Map(state.members.map(member => [member.memberId, member]))
  const normalizeHandle = (handle: string) => handle.replace(/^@/, '').normalize('NFKC').trim().toLowerCase()
  const handleCounts = new Map<string, number>()
  for (const { handle } of state.members) {
    const key = normalizeHandle(handle)
    handleCounts.set(key, (handleCounts.get(key) ?? 0) + 1)
  }
  const formatSubscriberList = (ids: readonly string[]): string => ids.map(id => {
    const member = memberById.get(id as never)
    if (member === undefined) return id
    const clean = `@${member.handle.replace(/^@/, '')}`
    const tags: string[] = []
    if ((handleCounts.get(normalizeHandle(member.handle)) ?? 0) > 1) tags.push(member.workspaceId)
    if (member.workspaceIds.length > 1) tags.push(t('extraToolsConvertCrossWorkspace', { count: member.workspaceIds.length }))
    return tags.length > 0 ? `${clean} (${tags.join(' · ')})` : clean
  }).join(', ')
  const notice = state.notice
  const conflict = notice?.kind === 'conflict' ? notice : undefined
  const latest = conflict?.latestGrants
  const conflictShown = conflict !== undefined
  const reviewReady = conflict !== undefined && latest !== undefined

  useEffect(() => {
    if (!conflictShown) return
    if (document.activeElement === document.body) conflictRef.current?.focus()
  }, [conflictShown])
  useEffect(() => {
    if (!reviewReady) return
    const active = document.activeElement
    if (active === document.body || active === conflictRef.current) reviewRef.current?.focus()
  }, [reviewReady])

  if (state.status === 'ready' && state.catalog.length === 0 && state.grants.length === 0 && state.mcpServers.length === 0 && (!notice || notice.kind === 'saved')) {
    return <SettingsGroup data-extra-tool-grants title={t('extraToolsTitle')}
      summary={notice ? <span role="status">{t('extraToolsSaved')}</span> : t('extraToolsCatalogEmpty')} />
  }

  // Index unambiguous probed MCP candidates by publicName so unattributed pool grants can confirm ownership.
  const probedCandidateByPublic = new Map<string, { readonly serverName: string; readonly rawName: string }>()
  for (const server of state.mcpServers) {
    if (!server.probed || !server.probeOk) continue
    for (const tool of server.tools) {
      if (tool.eligible && !tool.ambiguous) {
        probedCandidateByPublic.set(tool.publicName, { serverName: server.serverName, rawName: tool.rawName })
      }
    }
  }

  const matches = (...names: (string | undefined)[]) => names.some(name => name?.toLocaleLowerCase().includes(search))
  const visibleGrants = state.grants.filter(grant => matches(grant.name, grant.serverName, grant.rawName))
  const visibleCatalog = state.catalog.filter(name => !approvedNames.has(name) && !probedCandidateByPublic.has(name) && matches(name))
  const visibleServers = state.mcpServers.filter(server => matches(server.serverName)
    || server.tools.some(tool => matches(tool.publicName, tool.rawName)))
  const hasTools = state.catalog.length + state.grants.length + state.mcpServers.length > 0
  const retirementGrants = retiring === undefined ? [] : state.grants.filter(g => g.serviceId === retiring.serviceId)
  const affected = new Set(retirementGrants.flatMap(g => g.source === 'pool-shared'
    ? state.members.map(member => member.memberId) : g.assignedMemberIds))

  if (retiring !== undefined) {
    for (const member of state.members) {
      if (member.serviceSubscriptions?.some(sub => sub.serviceId === retiring.serviceId)) affected.add(member.memberId)
    }
  }

  const summary = state.status === 'ready' ? t('extraToolsSelected', { count: state.grants.length })
    : state.status === 'loading' ? t('extraToolsListLoading') : t('settingsUnavailable')

  return <SettingsGroup data-extra-tool-grants title={t('extraToolsTitle')} summary={summary} status={grantStatus(state, t)}>
    <div>
      <p className={css.groupIntro}>{t('extraToolsIntro')}</p>
      <p className={css.fieldHint}>{t('extraToolsRegistrationHint')}</p>
    </div>

    {state.status === 'loading'
      ? <p className={css.state} role="status">{t('extraToolsListLoading')}</p>
      : state.status === 'error'
        ? <div className={css.noticeBlock} role="alert">
          <p className={css.notice}>{t('extraToolsListFailed', { message: state.error ?? '' })}</p>
          <div className={css.stateAction}>
            <Button variant="outline" onClick={() => { face.load() }}>{t('retry')}</Button>
          </div>
        </div>
        : null}

    {state.status === 'ready' && !state.writable ? <p className={css.state}>{t('readOnly')}</p> : null}
    {state.status === 'ready' && state.writable && !state.profileScopeAvailable
      ? <p className={css.state} role="status">{t('extraToolsProfileScopeUnavailable')}</p>
      : null}

    {hasTools && <div className={css.extraSearch}>
      <label className={css.fieldLabel} htmlFor={searchId}>{t('extraToolsSearch')}</label>
      <Input
        id={searchId}
        type="search"
        aria-describedby={`${searchId}-hint`}
        value={state.search}
        placeholder={t('extraToolsSearchPlaceholder')}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => { setRetiring(undefined); face.setSearch(event.target.value) }}
      />
      <p className={css.fieldHint} id={`${searchId}-hint`}>{t('extraToolsSearchHint')}</p>
    </div>}

    {state.status === 'ready' && search !== '' && visibleCatalog.length + visibleGrants.length + visibleServers.length === 0
      ? <p className={css.state}>{t('extraToolsNoMatches')}</p>
      : null}

    {visibleGrants.length > 0 && <div className={css.selectionBlock} data-extra-tool-approved>
      <div className={css.missingHeading}>{t('extraToolsApprovedTitle')}</div>
      <ul className={css.grantList} aria-label={t('extraToolsApprovedTitle')}>
        {visibleGrants.map(grant => {
          const isShared = grant.source === 'legacy-shared' || grant.source === 'pool-shared'
          const canConvert = isShared && !grant.isBaseline && !grant.serviceRetired && state.profileScopeAvailable
          const availability = grantAvailabilityLabel(grant, t)
          const candidateAttribution = grant.source !== 'legacy-shared' && (grant.serviceId === undefined || grant.serviceRetired)
            ? probedCandidateByPublic.get(grant.name)
            : undefined
          return <li key={grant.name} className={css.grantRow} data-extra-tool-grant={grant.name} data-extra-tool-source={grant.source}>
            <div className={css.grantMeta}>
              <code className={css.toolName} title={grant.name}>{grant.rawName ?? grant.name}</code>
              <span className={css.grantBadge}>{sourceBadge(grant, t)}</span>
              {grant.serverName !== undefined && grant.rawName !== undefined && (
                <span className={css.grantBadge} data-extra-tool-mcp-attribution={grant.serverName}>
                  {t('extraToolsMcpAttributionBadge', { server: grant.serverName })}
                </span>
              )}
              {availability && <span className={isGrantUnavailable(grant) ? css.grantOfflineBadge : css.grantBadge}>{availability}</span>}
              {grant.source === 'legacy-shared' && grant.isBaseline
                && <p className={css.fieldHint}>{t('extraToolsLegacyBaselineHint')}</p>}
            </div>
            <div className={css.grantRowActions}>
              {candidateAttribution !== undefined && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={locked}
                  onClick={() => { face.confirmAttribution(grant.name, candidateAttribution.serverName, candidateAttribution.rawName) }}
                >
                  {t('extraToolsMcpConfirmAttribution')}
                </Button>
              )}
              {grant.source === 'pool-member' && !grant.serviceRetired && (
                <Button size="sm" variant="outline" disabled={locked} onClick={() => { face.shareAll(grant.name) }}>
                  {t('extraToolsShareAll')}
                </Button>
              )}
              {canConvert && (
                <Button size="sm" variant="outline" disabled={locked} onClick={() => { face.beginConvertToMember(grant.name) }}>
                  {t('extraToolsConvertToMember')}
                </Button>
              )}
              <Button size="sm" variant="outline" disabled={locked} onClick={() => { face.revoke(grant.name) }}>
                {t('extraToolsRevoke')}
              </Button>
            </div>
          </li>
        })}
      </ul>
    </div>}

    {state.pendingConvert !== undefined && <div className={css.convertPreview} role="group" aria-label={t('extraToolsConvertTitle', { name: state.pendingConvert.name })} data-extra-tool-convert-preview>
      <div className={css.conflictTitle}>{t('extraToolsConvertTitle', { name: state.pendingConvert.name })}</div>
      <p className={css.conflictText}>{t('extraToolsConvertHint')}</p>
      {state.members.length === 0
        ? <p className={css.state}>{t('extraToolsConvertNoMembers')}</p>
        : <>
          <p className={css.conflictText} data-extra-tool-convert-impact>
            {t('extraToolsConvertImpact', {
              retain: state.pendingConvert.retainMemberIds.length,
              lose: Math.max(0, state.members.length - state.pendingConvert.retainMemberIds.length),
            })}
          </p>
          <ul className={css.toolList}>
            {state.members.map(member => <li key={member.memberId}>
              <label className={css.toolChoice}>
                <input
                  type="checkbox"
                  checked={state.pendingConvert!.retainMemberIds.includes(member.memberId)}
                  disabled={locked}
                  onChange={() => { face.toggleRetainMember(member.memberId) }}
                />
                <span>@{member.handle.replace(/^@/, '')}</span>
                {(handleCounts.get(normalizeHandle(member.handle)) ?? 0) > 1 && <span className={css.grantBadge}>{member.workspaceId}</span>}
                {member.workspaceIds.length > 1 && (
                  <span className={css.grantBadge}>{t('extraToolsConvertCrossWorkspace', { count: member.workspaceIds.length })}</span>
                )}
              </label>
            </li>)}
          </ul>
        </>}
      <div className={css.extraActions}>
        <Button size="sm" variant="outline" disabled={state.saving} onClick={() => { face.cancelConvert() }}>{t('cancel')}</Button>
        <Button size="sm" variant="primary" disabled={locked} onClick={() => { face.confirmConvert() }}>{t('extraToolsConvertConfirm')}</Button>
      </div>
    </div>}

    {state.status === 'ready' && visibleServers.length > 0 && <div className={css.selectionBlock} data-extra-tool-mcp-servers>
      <div className={css.missingHeading}>{t('extraToolsMcpServersTitle')}</div>
      <p className={css.fieldHint}>{t('extraToolsMcpProbeHint')}</p>
      <ul className={css.grantList} aria-label={t('extraToolsMcpServersTitle')}>
        {visibleServers.map(server => {
          const isProbing = state.probingServer === server.serverName
          const unapprovedTools = server.tools.filter(tool => !approvedNames.has(tool.publicName)
            && tool.ineligibleReason !== 'loader' && matches(server.serverName, tool.rawName, tool.publicName))
          return <li key={server.serverName} className={css.mcpServerCard} data-extra-tool-mcp-server={server.serverName}>
            <div className={css.mcpServerHeader}>
              <div className={css.grantMeta}>
                <code className={css.toolName}>{server.serverName}</code>
                <span className={css.grantBadge}>{server.connectionState === 'ready' ? t('extraToolsMcpReady') : server.connectionState}</span>
                {server.observedMode !== 'unknown' && (
                  <span className={css.grantBadge}>{server.observedMode === 'on-demand' ? t('extraToolsMcpModeOnDemand') : t('extraToolsMcpModeEager')}</span>
                )}
                {server.probeTruncated && (
                  <span className={css.grantOfflineBadge}>{t('extraToolsMcpProbeTruncated')}</span>
                )}
              </div>
              <div className={css.grantRowActions}>
                {server.serviceId !== undefined && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={locked}
                    data-extra-tool-retire-service={server.serviceId}
                    onClick={event => {
                      retireTrigger.current = event.currentTarget
                      setRetiring({ serviceId: server.serviceId!, fence: state.settingsFence! })
                    }}
                  >
                    {t('extraToolsMcpRetireService')}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={state.saving || state.awaitingReview || state.probingServer !== undefined}
                  onClick={() => { face.probeMcpServer(server.serverName) }}
                >
                  {isProbing ? t('extraToolsMcpProbing') : t('extraToolsMcpProbe')}
                </Button>
              </div>
            </div>
            {retiring !== undefined && retiring.serviceId === server.serviceId && retiring.fence === state.settingsFence && (
              <div className={css.convertPreview} role="group" aria-label={t('extraToolsMcpRetireConfirm')}>
                <p className={css.conflictText} role="alert">
                  {t('extraToolsMcpRetireWarning', { server: server.serverName, tools: retirementGrants.length, members: affected.size })}
                  {affected.size > 0 && <span> {formatSubscriberList([...affected])}</span>}
                </p>
                <div className={css.grantRowActions}>
                  <Button size="sm" variant="outline" autoFocus onClick={() => {
                    setRetiring(undefined)
                    retireTrigger.current?.focus()
                  }}>{t('cancel')}</Button>
                  <Button size="sm" variant="primary" disabled={locked} onClick={() => {
                    setRetiring(undefined)
                    face.retireService(retiring.serviceId)
                  }}>{t('extraToolsMcpRetireConfirm')}</Button>
                </div>
              </div>
            )}
            {server.probed && server.probeOk === false && (
              <p className={css.notice} role="alert">
                {t('extraToolsMcpProbeFailed', { message: server.probeError ?? '' })}
              </p>
            )}
            {server.probed && server.probeOk === true && unapprovedTools.length > 0 && (
              <ul className={css.grantList} aria-label={server.serverName}>
                {unapprovedTools.map(tool => <li key={tool.rawName} className={css.grantRow} data-extra-tool-mcp-tool={tool.rawName}>
                  <div className={css.grantMeta}>
                    <code className={css.toolName}>{tool.rawName}</code>
                    {tool.publicName !== tool.rawName && <details className={css.toolIdentifier}>
                      <summary>{t('extraToolsMcpIdentifier')}</summary>
                      <code>{tool.publicName}</code>
                    </details>}
                    {!tool.registered && <span className={css.grantBadge}>{t('extraToolsMcpUnloadedBadge')}</span>}
                    {tool.ambiguous && (
                      <span className={css.grantOfflineBadge}>
                        {t('extraToolsMcpAmbiguousBadge', { servers: (tool.ambiguousWith ?? []).join(', ') })}
                      </span>
                    )}
                    {tool.description !== '' && <span className={css.fieldHint}>{tool.description}</span>}
                    {tool.subscriberMemberIds !== undefined && tool.subscriberMemberIds.length > 0 && (
                      <span className={css.grantImpact} data-extra-tool-subscriber-impact={tool.rawName}>
                        {t('extraToolsMcpApproveSubscriberImpact', {
                          count: tool.subscriberMemberIds.length,
                          members: formatSubscriberList(tool.subscriberMemberIds),
                        })}
                      </span>
                    )}
                    {tool.previouslyRevokedOrApproved && (
                      <span className={css.fieldHint} data-extra-tool-reapproval-notice={tool.rawName}>
                        {t('extraToolsMcpReapprovalHint')}
                      </span>
                    )}
                  </div>
                  {tool.eligible && (
                    <div className={css.grantRowActions}>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={locked || !state.profileScopeAvailable}
                        onClick={() => { face.approve(tool.publicName, 'member', { serverName: server.serverName, rawName: tool.rawName }) }}
                      >
                        {t('extraToolsApprove')}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={locked}
                        onClick={() => { face.approve(tool.publicName, 'shared', { serverName: server.serverName, rawName: tool.rawName }) }}
                      >
                        {t('extraToolsApproveShared')}
                      </Button>
                    </div>
                  )}
                </li>)}
              </ul>
            )}
          </li>
        })}
      </ul>
    </div>}

    {visibleCatalog.length > 0 && <ul className={css.grantList} aria-label={t('extraToolsCatalogLabel')} data-extra-tool-catalog>
      {visibleCatalog.map(name => <li key={name} className={css.grantRow}>
        <code className={css.toolName}>{name}</code>
        <div className={css.grantRowActions}>
          <Button size="sm" variant="primary" disabled={locked || !state.profileScopeAvailable} onClick={() => { face.approve(name, 'member') }}>
            {t('extraToolsApprove')}
          </Button>
          <Button size="sm" variant="outline" disabled={locked} onClick={() => { face.approve(name, 'shared') }}>
            {t('extraToolsApproveShared')}
          </Button>
        </div>
      </li>)}
    </ul>}

    {conflict === undefined ? null : <div className={css.conflict} ref={conflictRef} role="alert" tabIndex={-1} data-extra-tool-conflict>
      <div className={css.conflictTitle}>{t('extraToolsConflictTitle')}</div>
      <p className={css.conflictText}>{t('extraToolsConflict', { message: conflict.message })}</p>
      <p className={css.conflictText}>{t('extraToolsConflictDraftKept')}</p>
      {conflict.reloadFailure === undefined ? null
        : <p className={css.notice}>{t('extraToolsConflictReloadFailed', { message: conflict.reloadFailure })}</p>}
      <div className={css.conflictCommitted}>
        <span>{t('extraToolsCommitted')}</span>
        {latest === undefined
          ? <span className={css.emptyValue}>
            {conflict.reloadFailure === undefined
              ? t('extraToolsCommittedLoading')
              : t('extraToolsCommittedUnavailable')}
          </span>
          : latest.length === 0
            ? <span className={css.emptyValue}>{t('extraToolsEmpty')}</span>
            : latest.map(grant => <code key={grant.name} className={css.committedName}>{grant.name}</code>)}
      </div>
      <div className={css.stateAction}>
        <Button
          ref={reviewRef}
          variant="outline"
          disabled={latest === undefined || state.status !== 'ready'}
          onClick={() => { face.acknowledgeConflict() }}
        >
          {t('extraToolsConflictReviewed')}
        </Button>
      </div>
    </div>}

    {notice?.kind === 'saved' && (retiring === undefined || retiring.fence !== state.settingsFence)
      ? <p className={css.success} role="status">{t('extraToolsSaved')}</p>
      : null}
    {notice?.kind === 'rejected'
      ? <p className={css.notice} role="alert">{t('extraToolsRejected', { message: notice.message })}</p>
      : null}
    {notice?.kind === 'failed'
      ? <p className={css.notice} role="alert">{t('extraToolsWriteFailed', { message: notice.message })}</p>
      : null}
  </SettingsGroup>
}
