import { useEffect, useId, useRef } from 'react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import { extraToolGrantsDraftLocked, useExtraToolGrants, type ExtraToolGrantsFace } from './extra-tool-grants.ts'
import type { TeamSettingsProps } from './TeamSettingsSection.tsx'
import css from './team-settings.module.css'

function ToolChoices({ names, selected, locked, toggle, label }: {
  readonly names: readonly string[]
  readonly selected: readonly string[]
  readonly locked: boolean
  readonly toggle: (name: string) => void
  readonly label?: string
}) {
  return <ul className={css.toolList} aria-label={label}>
    {names.map(name => <li key={name}>
      <label className={css.toolChoice}>
        <input type="checkbox" checked={selected.includes(name)} disabled={locked} onChange={() => { toggle(name) }} />
        <code className={css.toolName}>{name}</code>
      </label>
    </li>)}
  </ul>
}

/**
 * The profile-wide exact tool-name grant editor. Its list and catalog have
 * independent failure states, and neither depends on the Human identity read.
 * @param props - the page dictionary and the controller shared by every render.
 * @returns the searchable multi-select, its draft actions, and save outcome.
 */
export function ExtraToolGrantsSettings(props: { t: TeamSettingsProps['t']; face: ExtraToolGrantsFace }) {
  const { t, face } = props
  const state = useExtraToolGrants(face)
  const headingId = useId()
  const searchId = useId()
  const conflictRef = useRef<HTMLDivElement | null>(null)
  const reviewRef = useRef<HTMLButtonElement | null>(null)
  const saveRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    face.load()
    face.loadCatalog()
  }, [face])

  const search = state.search.trim().toLocaleLowerCase()
  const visible = state.catalog.filter(name => name.toLocaleLowerCase().includes(search))
  const locked = extraToolGrantsDraftLocked(state)
  const toggle = (name: string): void => { face.toggle(name) }
  const notice = state.notice
  const conflict = notice?.kind === 'conflict' ? notice : undefined
  const latest = conflict?.latestCommitted
  const conflictShown = conflict !== undefined
  const reviewReady = conflict !== undefined && latest !== undefined

  // The Save control that opened a conflict is disabled, so focus would fall to
  // the document. Land it on the conflict itself, then on the review control
  // once the reload makes that control usable; a reader who moved on keeps
  // their place.
  useEffect(() => {
    if (!conflictShown) return
    const active = document.activeElement
    if (active === document.body || active === saveRef.current) conflictRef.current?.focus()
  }, [conflictShown])
  useEffect(() => {
    if (!reviewReady) return
    const active = document.activeElement
    if (active === document.body || active === conflictRef.current) reviewRef.current?.focus()
  }, [reviewReady])

  return <section className={css.extraTools} aria-labelledby={headingId} data-extra-tool-grants>
    <div className={css.extraToolHeading}>
      <h3 className={css.groupHeading} id={headingId}>{t('extraToolsTitle')}</h3>
      {state.listStatus === 'ready'
        ? <span className={css.extraToolCount}>{t('extraToolsSelected', { count: state.draft.length })}</span>
        : null}
    </div>
    <p className={css.groupIntro}>{t('extraToolsIntro')}</p>
    <p className={css.fieldHint}>{t('extraToolsRegistrationHint')}</p>

    {state.listStatus === 'loading'
      ? <p className={css.state} role="status">{t('extraToolsListLoading')}</p>
      : state.listStatus === 'error'
        ? <div className={css.noticeBlock} role="alert">
          <p className={css.notice}>{t('extraToolsListFailed', { message: state.listError ?? '' })}</p>
          <div className={css.stateAction}>
            <Button variant="outline" onClick={() => { face.load() }}>{t('retry')}</Button>
          </div>
        </div>
        : null}

    {state.listStatus === 'ready' && !state.writable
      ? <p className={css.state}>{t('readOnly')}</p>
      : null}

    <div className={css.extraSearch}>
      <label className={css.fieldLabel} htmlFor={searchId}>{t('extraToolsSearch')}</label>
      <Input
        id={searchId}
        type="search"
        value={state.search}
        placeholder={t('extraToolsSearchPlaceholder')}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => { face.setSearch(event.target.value) }}
      />
      <p className={css.fieldHint}>{t('extraToolsSearchHint')}</p>
    </div>

    {state.catalogStatus === 'loading'
      ? <p className={css.state} role="status">{t('extraToolsCatalogLoading')}</p>
      : state.catalogStatus === 'error'
        ? <div className={css.noticeBlock} role="alert">
          <p className={css.notice}>{t('extraToolsCatalogFailed', { message: state.catalogError ?? '' })}</p>
          <div className={css.stateAction}>
            <Button variant="outline" onClick={() => { face.loadCatalog() }}>{t('retry')}</Button>
          </div>
        </div>
        : null}

    {state.catalogStatus === 'ready' && state.catalog.length === 0
      ? <p className={css.state}>{t('extraToolsCatalogEmpty')}</p>
      : null}
    {state.catalogStatus === 'ready' && state.catalog.length > 0 && visible.length === 0
      ? <p className={css.state}>{t('extraToolsNoMatches')}</p>
      : null}
    {visible.length === 0 ? null : <ToolChoices names={visible} selected={state.draft} locked={locked} toggle={toggle} label={t('extraToolsCatalogLabel')} />}

    {state.catalogStatus === 'ready' || state.draft.length === 0 ? null
      : <div className={css.selectionBlock} data-extra-tool-selected>
        <div className={css.missingHeading}>{t('extraToolsSelectedTitle')}</div>
        <p className={css.fieldHint}>{t('extraToolsSelectedHint')}</p>
        <ToolChoices names={state.draft} selected={state.draft} locked={locked} toggle={toggle} />
      </div>}

    {state.catalogStatus !== 'ready' || state.missing.length === 0 ? null
      : <div className={css.unavailableTools} data-extra-tool-missing>
      <p className={css.fieldHint}>{t('extraToolsMissingTitle')}</p>
        <ToolChoices names={state.missing} selected={state.draft} locked={locked} toggle={toggle} />
      </div>}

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
            : latest.map(name => <code key={name} className={css.committedName}>{name}</code>)}
      </div>
      <div className={css.stateAction}>
        <Button
          ref={reviewRef}
          variant="outline"
          disabled={latest === undefined || state.listStatus !== 'ready'}
          onClick={() => { face.acknowledgeConflict() }}
        >
          {t('extraToolsConflictReviewed')}
        </Button>
      </div>
    </div>}

    <div className={css.extraActions}>
      <Button
        disabled={locked || state.draft.length === 0}
        onClick={() => { face.clear() }}
      >
        {t('extraToolsClear')}
      </Button>
      <span className={css.actionSpacer} />
      <Button disabled={!state.canDiscard} onClick={() => { face.discard() }}>
        {t('cancel')}
      </Button>
      <Button
        ref={saveRef}
        variant="primary"
        disabled={!state.canSave}
        onClick={() => { face.save() }}
      >
        {state.saving ? t('saving') : t('save')}
      </Button>
    </div>
    {notice?.kind === 'saved'
      ? <p className={css.success} role="status">{t('extraToolsSaved')}</p>
      : null}
    {notice?.kind === 'rejected'
      ? <p className={css.notice} role="alert">{t('extraToolsRejected', { message: notice.message })}</p>
      : null}
    {notice?.kind === 'failed'
      ? <p className={css.notice} role="alert">{t('extraToolsWriteFailed', { message: notice.message })}</p>
      : null}
  </section>
}
