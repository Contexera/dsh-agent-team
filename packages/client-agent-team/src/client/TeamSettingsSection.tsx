import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import {
  useHumanIdentity,
  type TeamHumanIdentityFace,
  type TeamHumanProfileActionOutcome,
} from './human-identity.ts'
import type { ExtraToolGrantsFace } from './extra-tool-grants.ts'
import { ExtraToolGrantsSettings } from './ExtraToolGrantsSettings.tsx'
import { EnvironmentCheck } from './EnvironmentCheck.tsx'
import type { TeamEnvironmentSource } from './environment-check.ts'
import type { TeamConfigFace, WorkerConfigFace, WakeRecycleConfigFace } from './team-config.ts'
import { ContextSettings, WorkerSettings, WakeRecycleSettings } from './TeamConfigurationSettings.tsx'
import { HumanProfileSettings } from './HumanProfileSettings.tsx'
import { ChatStyleSettings } from './ChatStyleSettings.tsx'
import css from './team-settings.module.css'

/** The Team's settings page: identity, the Host row's two configuration groups, the local environment check, and the version footnote. It owns no durable fact and no copy of one — identity writes through the Team Remote, both groups through the shared configuration form — and a failed write keeps the typed value and reports the Host's reason. */

export interface TeamSettingsInjected {
  /** The shared Human identity projection: profile facts plus post-write refresh. */
  identity: TeamHumanIdentityFace
  /** Persist one renamed display name; the failure message when the Host refuses it. */
  saveName: (name: string) => Promise<TeamHumanProfileActionOutcome>
  /** Upload one image file, persist its reference; the failure message when it does not stick. */
  uploadAvatar: (file: File) => Promise<TeamHumanProfileActionOutcome>
  removeAvatar: () => Promise<TeamHumanProfileActionOutcome>
  environment: TeamEnvironmentSource
  /** The Host row's compaction threshold; absent when the settings service is. */
  teamConfig?: TeamConfigFace | undefined
  /** The Host row's Worker delegation group; absent when the settings service is. */
  workerConfig?: WorkerConfigFace | undefined
  /** The Host row's wake-recycling group; absent when the settings service is. */
  wakeRecycleConfig?: WakeRecycleConfigFace | undefined
  /** The profile-wide exact tool-name grants; absent when either Remote is. */
  extraToolGrants?: ExtraToolGrantsFace | undefined
}

export type TeamSettingsProps =
  & PropsRuntime<'settings.section'>
  & PropsLocale<'team'>
  & TeamSettingsInjected

export function TeamSettingsSection(props: TeamSettingsProps) {
  const { t, identity } = props
  const profile = useHumanIdentity(identity)

  return <div className={css.section}>
    <h2 className={css.heading}>{t('teamSettingsTitle')}</h2>
    <p className={css.intro}>{t('teamSettingsIntro')}</p>
    <HumanProfileSettings profile={profile} identity={identity} t={t} saveName={props.saveName} uploadAvatar={props.uploadAvatar} removeAvatar={props.removeAvatar} />
    {props.extraToolGrants === undefined ? null : <ExtraToolGrantsSettings t={t} face={props.extraToolGrants} />}
    <ChatStyleSettings t={t} />
    {props.teamConfig === undefined ? null : <ContextSettings t={t} face={props.teamConfig} />}
    {props.wakeRecycleConfig === undefined ? null : <WakeRecycleSettings t={t} face={props.wakeRecycleConfig} />}
    {props.workerConfig === undefined ? null : <WorkerSettings t={t} face={props.workerConfig} />}
    <div className={css.environment}>
      <EnvironmentCheck t={t} environment={props.environment} />
    </div>
    {profile.version === undefined && profile.repoUrl === undefined ? null : <div className={css.footnote}>
      {profile.version === undefined ? null : <span>{t('humanSettingsVersion', { version: profile.version })}</span>}
      {profile.version === undefined || profile.repoUrl === undefined ? null : <span aria-hidden="true">·</span>}
      {profile.repoUrl === undefined
        ? null
        : <a className={css.link} href={profile.repoUrl} target="_blank" rel="noreferrer">GitHub</a>}
      {profile.latestVersion === undefined
        ? null
        : <a
            className={css.link}
            href={`${profile.repoUrl ?? ''}/releases`}
            target="_blank"
            rel="noreferrer"
          >{t('humanSettingsUpdateAvailable', { version: profile.latestVersion })}</a>}
    </div>}
  </div>
}
