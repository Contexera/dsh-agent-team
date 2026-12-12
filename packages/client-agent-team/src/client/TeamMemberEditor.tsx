import { useId, useState } from 'react'
import type { AgentTeamClientMemberStatus, AgentTeamModelSelection } from '@contexera/dsh-agent-team/types'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamSidebarProps } from './slots.ts'
import { ModelPickerField, sameModel } from './MemberModelPicker.tsx'
import { TeamMemberAvatar } from './TeamMemberAvatar.tsx'
import { MemberRemindersSection } from './MemberRemindersSection.tsx'
import { MemberWorkerRunsSection } from './MemberWorkerRunsSection.tsx'
import { mintRequestId } from './requests.ts'
import { useEditDialogSave } from './team-dialog-save.ts'
import { TeamEditorDialog, TeamEditorFields } from './TeamEditorDialog.tsx'
import createCss from './create.module.css'

/**
 * The manual generation swap: an operator intervention, not a profile fact, so
 * it lives outside the edit form like the reminders and the Worker runs. One
 * click arms it — the notice names what the swap costs before it is spent — and
 * the second click spends it; the Host's answer is the only confirmation, with
 * a guard's keep reason rendered verbatim rather than softened.
 */
export function MemberRecycleSection({ status, recycleMember, disabled, t }: {
  readonly status: AgentTeamClientMemberStatus
  readonly recycleMember: TeamSidebarProps['recycleMember']
  readonly disabled: boolean
  readonly t: TeamSidebarProps['t']
}) {
  const headingId = useId()
  const [armed, setArmed] = useState(false)
  const [pending, setPending] = useState(false)
  const [outcome, setOutcome] = useState<{ text: string; failure: boolean }>()
  const name = status.member.handle.replace(/^@/, '')
  const busy = disabled || pending
  const recycle = async (): Promise<void> => {
    if (pending) return
    setPending(true)
    try {
      const result = await recycleMember({
        requestId: mintRequestId(),
        workspaceId: status.member.workspaceId,
        memberId: status.member.memberId,
      })
      setArmed(false)
      if (!result.ok) {
        setOutcome({ text: result.error.message, failure: true })
      } else if (result.value.outcome === 'recycled') {
        setOutcome({ text: t('recycleAgentDone', { name }), failure: false })
      } else {
        setOutcome({ text: t('recycleAgentKept', { reason: result.value.reason ?? '' }), failure: true })
      }
    } catch (cause) {
      setArmed(false)
      setOutcome({ text: cause instanceof Error ? cause.message : String(cause), failure: true })
    } finally {
      setPending(false)
    }
  }
  return (
    <div className={createCss.section} role="group" aria-labelledby={headingId} data-team-member-recycle>
      <div className={createCss.recycleRow}>
        <div className={createCss.recycleInfo}>
          <h3 className={createCss.groupHeading} id={headingId}>{t('recycleSectionTitle')}</h3>
          <p className={createCss.notice}>{armed ? t('recycleAgentNotice', { name }) : t('recycleIntro')}</p>
        </div>
        <div className={createCss.recycleActions}>
          <Button size="sm" variant="outline" disabled={busy} aria-expanded={armed}
            onClick={() => { setOutcome(undefined); setArmed(!armed) }}>
            {armed ? t('recycleAgentDismiss') : t('recycleAgent')}
          </Button>
          {armed && <Button size="sm" variant="primary" disabled={busy} onClick={() => { void recycle() }}>
            {t('recycleAgentConfirm')}
          </Button>}
        </div>
      </div>
      {outcome !== undefined && outcome.failure && <p className={createCss.error} role="alert">{outcome.text}</p>}
      {outcome !== undefined && !outcome.failure && <p className={createCss.notice} role="status">{outcome.text}</p>}
    </div>
  )
}


export function AgentEditorDialog({ status, updateMember, recycleMember, loadModels, loadMemberReminders, cancelMemberReminder, loadWorkerRuns, stopWorker, inspectWorker, onCommitted, onClose, t }: {
  readonly status: AgentTeamClientMemberStatus
  readonly updateMember: TeamSidebarProps['updateMember']
  readonly recycleMember: TeamSidebarProps['recycleMember']
  readonly loadModels: TeamSidebarProps['loadModels']
  readonly loadMemberReminders: TeamSidebarProps['loadMemberReminders']
  readonly cancelMemberReminder: TeamSidebarProps['cancelMemberReminder']
  readonly loadWorkerRuns: TeamSidebarProps['loadWorkerRuns']
  readonly stopWorker: TeamSidebarProps['stopWorker']
  readonly inspectWorker: TeamSidebarProps['inspectWorker']
  readonly onCommitted: () => Promise<void> | void
  readonly onClose: () => void
  readonly t: TeamSidebarProps['t']
}) {
  const memberId = status.member.memberId
  const [handle, setHandle] = useState(status.member.handle)
  const [description, setDescription] = useState(status.member.description)
  const [model, setModel] = useState<AgentTeamModelSelection | undefined>(status.member.model)
  const { saving, error, save, invalidate } = useEditDialogSave({
    save: updateMember,
    onCommitted,
    onClose,
  })
  const dirty = handle.trim() !== status.member.handle || description.trim() !== status.member.description
    || !sameModel(model, status.member.model)
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const normalizedHandle = handle.trim()
    const normalizedDescription = description.trim()
    if (saving || !dirty || normalizedHandle.length === 0) return
    const payload = {
      memberId,
      handle: normalizedHandle,
      description: normalizedDescription,
      // A Member always runs an explicit route and the Host refuses to clear one, so a record that has none yet simply
      // leaves the field out. Capabilities stay out of the payload so a Remote-written override is left alone.
      ...(model === undefined ? {} : { model }),
    }
    await save(previous => previous !== undefined && previous.memberId === payload.memberId
      && previous.handle === payload.handle && previous.description === payload.description
      && sameModel(previous.model, model) ? previous : {
      requestId: mintRequestId(),
      ...payload,
    })
  }

  return (
    <TeamEditorDialog
      open
      onClose={onClose}
      title={t('editAgent')}
      avatar={<TeamMemberAvatar status={status} t={t} />}
      subject={`@${status.member.handle.replace(/^@/, '')}`}
      busy={saving}
      error={error}
      t={t}
      submit={<Button type="submit" form="team-agent-edit-form" variant="primary" disabled={saving || !dirty || handle.trim().length === 0}>{saving ? t('editSaving') : t('editSave')}</Button>}
    >
      <form id="team-agent-edit-form" className={createCss.form} onSubmit={event => { void submit(event) }}>
        <TeamEditorFields kind="agent" name={handle} description={description} disabled={saving} t={t}
          onNameChange={value => { setHandle(value); invalidate() }}
          onDescriptionChange={value => { setDescription(value); invalidate() }} />
        <ModelPickerField model={model} onModelChange={choice => { invalidate(); setModel(choice) }} loadModels={loadModels} disabled={saving} t={t} />
      </form>
      {/* Outside the form: a generation swap is its own write, never part of the profile save. */}
      <MemberRecycleSection status={status} recycleMember={recycleMember} disabled={saving} t={t} />
      {/* Outside the form: a reminder withdrawal is its own write, never part of the profile save. */}
      <MemberRemindersSection
        workspaceId={status.member.workspaceId}
        memberId={memberId}
        loadMemberReminders={loadMemberReminders}
        cancelMemberReminder={cancelMemberReminder}
        disabled={saving}
        t={t}
      />
      <MemberWorkerRunsSection
        workspaceId={status.member.workspaceId}
        memberId={memberId}
        loadWorkerRuns={loadWorkerRuns}
        stopWorker={stopWorker}
        inspectWorker={inspectWorker}
        disabled={saving}
        t={t}
      />
    </TeamEditorDialog>
  )
}
