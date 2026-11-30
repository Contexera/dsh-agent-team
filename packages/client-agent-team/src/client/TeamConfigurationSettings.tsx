import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { Button, IconChevronDownOutlineRegular, Input, SettingsForm, SettingsValueField, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import { WORKER_ENGINES } from '@contexera/dsh-agent-team/worker-settings'
import { formLabels } from './locales.ts'
import { useTeamConfig, useWorkerConfig, type TeamConfigFace, type WorkerConfigFace } from './team-config.ts'
import type { TeamSettingsProps } from './TeamSettingsSection.tsx'
import { WORKER_ENGINE_COPY, workerEngineName } from './worker-copy.ts'
import css from './team-settings.module.css'

/**
 * The Host row's compaction group, staged by the shared settings form.
 *
 * It is a group of its own rather than a row in the identity list: its save is
 * a settings-document write with its own revision fence, while the rows above
 * write through the Team Remote. Two saves in one form would make one button
 * two different transactions.
 * @param props - the page's locale reader and the configuration group's face.
 * @returns the group's heading, its one field, and its save.
 */
export function ContextSettings(props: { t: TeamSettingsProps['t']; face: TeamConfigFace }) {
  const { t, face } = props
  const state = useTeamConfig(face)
  const headingId = useId()
  return <section className={css.context} aria-labelledby={headingId}>
    <h3 className={css.groupHeading} id={headingId}>{t('memberCompactionTitle')}</h3>
    <SettingsForm labels={formLabels(t)} state={state} onSave={face.save} onDiscard={face.discard}>
      <div className={css.fieldStack}>
        <SettingsValueField
          id="plugin-config-team-member-compaction-tokens"
          label={t('memberCompactionTokens')}
          hint={t('memberCompactionTokenHint')}
          placeholder="256K"
          overriddenLabel={t('overridden')}
          resetLabel={t('reset')}
          invalidLabel={t('memberCompactionTokenInvalid')}
          numeric
          disabled={!state.writable || state.saving}
          {...state.tokens}
          onEdit={(text) => { face.edit('tokens', text) }}
          onReset={() => { face.resetField('tokens') }}
        />
      </div>
    </SettingsForm>
  </section>
}

/**
 * One labelled control in a settings group, in the shipped field's rhythm, for
 * what that field does not cover: a native select and a typed path. The hint is
 * the control's description, so the guidance is read with the field.
 * @param props - the field's copy, the control's id, and the control itself.
 * @returns the labelled field.
 */
function Field(props: {
  id: string
  label: string
  hint: ReactNode
  render: (describedBy: string) => ReactNode
}) {
  const hintId = `${props.id}-hint`
  return <div className={css.field}>
    <label className={css.fieldLabel} htmlFor={props.id}>{props.label}</label>
    {props.render(hintId)}
    <p className={css.fieldHint} id={hintId}>{props.hint}</p>
  </div>
}

/**
 * The Host row's Worker group. It is a disclosure rather than an open block: the
 * group is opt-in, so a closed row states what it is set to in one phrase and
 * costs one line of the page. Open, the hierarchy is the panel inside it — the
 * switch, then the engines as one nested surface — so no rule is needed to
 * separate a level from the level it contains.
 * @param props - the page's locale reader and the Worker group's face.
 * @returns the group's summary row and, open, its switches and fields.
 */
export function WorkerSettings(props: { t: TeamSettingsProps['t']; face: WorkerConfigFace }) {
  const { t, face } = props
  const state = useWorkerConfig(face)
  const headingId = useId()
  const bodyId = useId()
  const prefix = useId()
  const [open, setOpen] = useState(false)
  const on = state.enabled.text === 'true'
  const locked = !state.writable || state.saving
  const engineLocked = locked || !on
  const defaultEngine = state.defaultEngine.text
  // A row whose default engine is off refuses every delegation that names none.
  const defaultEngineOff = (defaultEngine === 'codex' ? state.codexEnabled : state.claudeEnabled).text !== 'true'
  const enabled = WORKER_ENGINES.filter(engine => (engine === 'codex' ? state.codexEnabled : state.claudeEnabled).text === 'true')
  const summary = !on
    ? t('workerCollapsedOff')
    : enabled.length === 0
      ? t('workerCollapsedOnNoEngine')
      : t('workerCollapsedOnEngines', { engines: enabled.map(engine => workerEngineName(t, engine)).join(' · ') })
  return <section className={css.worker} aria-labelledby={headingId} data-worker-settings>
    <button type="button" className={css.workerToggle} aria-expanded={open} aria-controls={bodyId}
      onClick={() => { setOpen(value => !value) }}>
      <span className={css.groupHeading} id={headingId}>{t('workerTitle')}</span>
      <span className={css.workerToggleSummary}>{summary}</span>
      <span className={`${css.chevron} ${open ? css.chevronOpen : ''}`} aria-hidden><IconChevronDownOutlineRegular /></span>
    </button>
    <div id={bodyId} hidden={!open} className={css.workerBody}>
      <p className={css.groupIntro}>{t('workerIntro')}</p>
      <SettingsForm labels={formLabels(t)} state={state} onSave={face.save} onDiscard={face.discard}>
        <div className={css.workerFields}>
          <div className={css.row}>
            <div className={css.rowText}>
              <div className={css.title}>{t('workerEnabled')}</div>
              <div className={css.desc}>{t('workerEnabledHint')}</div>
            </div>
            <div className={css.controls}>
              <Switch
                checked={on}
                label={t('workerEnabled')}
                disabled={locked}
                onChange={(next) => { face.setSwitch('enabled', next) }}
              />
            </div>
          </div>
          <div className={css.enginePanel}>
            <div className={css.defaultEngine}>
              <label className={css.fieldLabel} htmlFor={`${prefix}-default-engine`}>{t('workerDefaultEngine')}</label>
              <select
                id={`${prefix}-default-engine`}
                className={`${css.control} ${css.select}`}
                value={defaultEngine}
                aria-describedby={defaultEngineOff ? `${prefix}-default-engine-note` : undefined}
                disabled={engineLocked}
                onChange={(event) => { face.edit('defaultEngine', event.target.value) }}
              >
                {WORKER_ENGINES.map(engine => <option key={engine} value={engine}>{workerEngineName(t, engine)}</option>)}
              </select>
              {!defaultEngineOff ? null : <p className={css.defaultEngineNote} id={`${prefix}-default-engine-note`}>
                {t('workerDefaultEngineUnavailable')}
              </p>}
            </div>
            {WORKER_ENGINES.map((engine) => {
              const name = workerEngineName(t, engine)
              const pathId = `${prefix}-${engine}-path`
              const isCodex = engine === 'codex'
              return <div className={css.engine} key={engine} data-worker-engine={engine}>
                <div className={css.engineHead}>
                  <span className={css.engineName}>{name}</span>
                  <Switch
                    checked={(isCodex ? state.codexEnabled : state.claudeEnabled).text === 'true'}
                    label={t('workerEngineSwitch', { engine: name })}
                    disabled={engineLocked}
                    onChange={(next) => { face.setSwitch(isCodex ? 'codexEnabled' : 'claudeEnabled', next) }}
                  />
                </div>
                <Field
                  id={pathId}
                  label={t('workerExecutable')}
                  hint={t('workerExecutableHint', { command: WORKER_ENGINE_COPY[engine].command })}
                  render={describedBy => <input
                    id={pathId}
                    className={css.control}
                    value={(isCodex ? state.codexExecutable : state.claudeExecutable).text}
                    // Both engines label this field the same way, so the engine is
                    // what tells a screen reader which path it is on.
                    aria-label={t('workerExecutableFor', { engine: name })}
                    aria-describedby={describedBy}
                    placeholder={t('workerExecutablePlaceholder', { command: WORKER_ENGINE_COPY[engine].command })}
                    spellCheck={false}
                    autoComplete="off"
                    disabled={engineLocked}
                    onChange={(event) => { face.edit(isCodex ? 'codexExecutable' : 'claudeExecutable', event.target.value) }}
                  />}
                />
              </div>
            })}
          </div>
        </div>
      </SettingsForm>
    </div>
  </section>
}
