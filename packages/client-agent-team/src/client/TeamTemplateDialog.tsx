import { useEffect, useRef, useState } from 'react'
import type { AgentTeamClientMemberStatus, AgentTeamModelSelection, AgentTeamProjectRef } from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamConversationProps } from './slots.ts'
import { ModelPickerField } from './MemberModelPicker.tsx'
import { TeamEditorDialog } from './TeamEditorDialog.tsx'
import { collaborationTemplatesForLocale, type CollaborationTemplateId } from './team-templates.ts'
import {
  availableTeammates, cleanHandle, createFromTemplate, templateConflict, templateDraft, templateProgress,
  type TemplateDraft, type TemplateHost, type TemplateMember,
} from './template-creation.ts'
import css from './create.module.css'
import styles from './workspace-overview.module.css'

type Props = TemplateHost & Pick<TeamConversationProps, 'loadModels'> & {
  initialTemplateId: CollaborationTemplateId
  workspaceId: WorkspaceId
  roster: readonly AgentTeamClientMemberStatus[]
  onCommitted: (firstProjectRef?: AgentTeamProjectRef) => void
  onClose: () => void
}

function TeammateField({ member, index, candidates, members, locked, change, loadModels, t }: Pick<Props, 'loadModels' | 't'> & {
  member: TemplateMember
  index: number
  candidates: readonly AgentTeamClientMemberStatus[]
  members: readonly TemplateMember[]
  locked: boolean
  change: (patch: Partial<TemplateMember>) => void
}) {
  const isNew = member.source === 'new'
  const selected = candidates.find(entry => entry.member.memberId === member.source)
  const handle = cleanHandle(member.handle)
  return <div className={styles.memberDraft} data-team-template-member={member.key}>
    {(!isNew || candidates.length > 0) && <label className={css.field}>
      <span>{t('templateDialogMemberLabel', { number: index + 1 })}</span>
      <select className={css.selectTrigger} disabled={locked} value={isNew || selected ? member.source : ''}
        onChange={event => { change({ source: event.target.value as TemplateMember['source'] }) }}>
        <option value="" disabled>{t('templateDialogChoose')}</option>
        {candidates.map(({ member: option }) => (
          <option key={option.memberId} value={option.memberId}
            disabled={members.some(other => other.key !== member.key && other.source === option.memberId)}>
            @{cleanHandle(option.handle)}
          </option>
        ))}
        <option value="new">{t('templateDialogNew')}</option>
      </select>
      {selected?.member.model && <span className={css.notice}>{selected.member.model.model}</span>}
    </label>}
    {isNew && <>
      <div className={styles.draftHead}>
        <label className={css.field}>
          <span>{t('agentName')}</span>
          <Input className={css.input!} value={member.handle} disabled={locked}
            onChange={event => { change({ handle: event.target.value }) }} />
        </label>
        <button type="button" className={styles.inlineLinkButton} disabled={locked}
          onClick={() => { change({ separateModel: !member.separateModel }) }}>
          {member.separateModel ? t('templateDialogUseSharedModel') : t('templateDialogCustomModel')}
        </button>
      </div>
      {!handle && <p className={css.notice}>{t('templateDialogMemberNameRequired')}</p>}
      {member.separateModel && <>
        <ModelPickerField model={member.model} onModelChange={model => { change({ model }) }}
          loadModels={loadModels} disabled={locked} t={t} />
        {!member.model && <p className={css.notice}>{t('templateDialogMemberModelRequired', { name: handle || member.key })}</p>}
      </>}
      <details className={styles.description} open={member.description !== '' || undefined}>
        <summary>{t('templateDialogDetails')}</summary>
        <textarea className={css.textarea} rows={2} value={member.description} disabled={locked}
          aria-label={t('agentDescription')} placeholder={t('agentDescriptionPlaceholder')}
          onChange={event => { change({ description: event.target.value }) }} />
      </details>
    </>}
  </div>
}

export function TeamTemplateDialog(props: Props) {
  const { initialTemplateId, workspaceId, roster, loadModels, onCommitted, onClose, t } = props
  const templates = collaborationTemplatesForLocale(t('localeCode'))
  const candidates = availableTeammates(roster, workspaceId)
  const [selected, setSelected] = useState(initialTemplateId)
  const template = templates.find(entry => entry.id === selected)!
  const [drafts, setDrafts] = useState(() => new Map(templates.map(entry => [
    entry.id, templateDraft(entry, candidates.length > 0),
  ])))
  const draft = drafts.get(selected)!
  const [sharedModel, setSharedModel] = useState<AgentTeamModelSelection>()
  const [review, setReview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string>()
  const [progress] = useState(templateProgress)
  const heading = useRef<HTMLHeadingElement>(null)
  const selectedChip = useRef<HTMLButtonElement>(null)
  const wasReview = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  useEffect(() => {
    if (review) heading.current?.focus()
    else if (wasReview.current) selectedChip.current?.focus()
    wasReview.current = review
  }, [review])

  function update(patch: Partial<TemplateDraft>) {
    setFailure(undefined)
    setDrafts(new Map(drafts).set(selected, { ...draft, ...patch }))
  }

  function updateProject(index: number, patch: Partial<TemplateDraft['projects'][number]>) {
    update({ projects: draft.projects.map((entry, i) => i === index ? { ...entry, ...patch } : entry) })
  }

  const newMembers = draft.members.filter(member => member.source === 'new')
  const usesShared = newMembers.some(member => !member.separateModel)
  const hasUnconfirmed = progress.requests.size > 0
  const conflict = saving ? undefined : templateConflict(draft, sharedModel, roster, workspaceId, progress, t, false)
  const ready = !conflict && draft.projects.every(project => project.name.trim())
    && draft.members.every(member => member.source !== '')
    && newMembers.every(member => cleanHandle(member.handle) && (member.separateModel ? member.model : sharedModel))
  const changed = progress.members.size > 0 || progress.projects.size > 0
  const choices = draft.members.map(member => {
    const existing = candidates.find(entry => entry.member.memberId === member.source)?.member
    const model = existing?.model ?? (member.source === 'new' ? member.separateModel ? member.model : sharedModel : undefined)
    return { key: member.key, isNew: member.source === 'new', handle: cleanHandle(existing?.handle ?? member.handle), model }
  })

  async function save() {
    if (!ready || saving) return
    setSaving(true)
    setFailure(undefined)
    try {
      const firstProject = await createFromTemplate(props, workspaceId, draft, sharedModel, progress)
      if (mounted.current) {
        onClose()
        onCommitted(firstProject)
      }
    } catch (cause) {
      if (!mounted.current) return
      const message = cause instanceof Error ? cause.message : String(cause)
      const hint = progress.members.size || progress.projects.size ? t('templateDialogPartialFailure')
        : progress.requests.size ? t('templateDialogUnknown') : ''
      setFailure([message, hint].filter(Boolean).join(' '))
      onCommitted()
    } finally {
      if (mounted.current) setSaving(false)
    }
  }

  const footer = review ? <>
    <Button variant="outline" disabled={saving || hasUnconfirmed} onClick={() => { setReview(false); setFailure(undefined) }}>
      {t('templateDialogBack')}
    </Button>
    <Button variant="primary" disabled={!ready || saving} onClick={() => { void save() }}>
      {saving ? t('templateDialogApplying') : failure ? t('retry')
        : newMembers.length ? t('templateDialogApply') : t('templateDialogProjectOnly')}
    </Button>
  </> : <Button variant="primary" disabled={!ready} onClick={() => { setReview(true) }}>
    {t('templateDialogNext')}
  </Button>

  return <TeamEditorDialog open onClose={() => { if (!saving) onClose() }} title={t('templateDialogTitle')}
    {...(review ? { subject: template.title } : {})} busy={saving} error={failure ?? conflict} t={t} submit={footer}>
    <div className={css.form} data-team-template-dialog>
      {!review ? <>
        <div className={styles.templatePickerRow} role="group" aria-label={t('templateDialogSelectLabel')}>
          {templates.map(item => <button key={item.id} type="button" className={styles.templateChip}
            ref={item.id === selected ? selectedChip : undefined}
            aria-pressed={item.id === selected} data-modal-autofocus={item.id === selected || undefined}
            disabled={(changed || hasUnconfirmed) && item.id !== selected}
            onClick={() => { setSelected(item.id) }}>{item.title}</button>)}
        </div>
        <div className={styles.whyCallout}>
          <strong className={styles.whyHeading}>{t('templateDialogWhyLabel')}</strong>
          <p className={css.notice}>{template.whyItWorks}</p>
        </div>
        {draft.projects.map((project, index) => {
          const locked = hasUnconfirmed || progress.projects.has(project.key)
          return <div className={styles.draftCard} key={project.key} data-team-template-project={project.key}>
            <label className={css.field}>
              <span>{t('templateDialogName')}</span>
              <Input className={css.input!} value={project.name} disabled={locked}
                onChange={event => { updateProject(index, { name: event.target.value }) }} />
            </label>
            {!project.name.trim() && <p className={css.notice}>{t('templateDialogProjectNameRequired')}</p>}
            <label className={css.field}>
              <span>{t('templateDialogGoal')}{t('optionalSuffix')}</span>
              <textarea className={css.textarea} rows={2} disabled={locked} value={project.description}
                onChange={event => { updateProject(index, { description: event.target.value }) }} />
            </label>
          </div>
        })}
        {usesShared && <div className={styles.sharedModelBox}>
          <ModelPickerField label={t('templateDialogSharedModel')} model={sharedModel} onModelChange={setSharedModel} loadModels={loadModels}
            disabled={hasUnconfirmed || newMembers.some(member => !member.separateModel && progress.members.has(member.key))} t={t} />
          {!sharedModel && <p className={css.notice}>{t('templateDialogModelRequired')}</p>}
        </div>}
        <div className={styles.draftList}>
          <h3 className={css.groupHeading}>{t('templateDialogTeammatesTitle')}</h3>
          {draft.members.map((member, index) => <TeammateField key={`${selected}:${member.key}`} member={member}
            index={index} candidates={candidates} members={draft.members} loadModels={loadModels} t={t}
            locked={hasUnconfirmed || progress.members.has(member.key) || draft.projects.some(project => progress.grants.has(`${project.key}:${member.key}`))}
            change={patch => { update({ members: draft.members.map(entry => entry === member ? { ...member, ...patch } : entry) }) }}
          />)}
        </div>
      </> : <>
        <h3 className={css.groupHeading} tabIndex={-1} ref={heading}>{t('templateDialogProjectsTitle')}</h3>
        <div className={styles.memberSummary}>
          {choices.map(choice => <div key={choice.key}>
            <strong>@{choice.handle}</strong>
            <span>{t(choice.isNew ? 'templateDialogNewTag' : 'templateDialogExistingTag')}</span>
            {choice.model && <span>{choice.model.model}</span>}
          </div>)}
          {newMembers.length > 0 && <p className={css.notice}>{t('templateDialogAllProjects')}</p>}
        </div>
        <div className={styles.whyCallout}>
          <strong className={styles.whyHeading}>{t('templateDialogOwnerTitle')}</strong>
          <p className={css.notice}>{t('templateDialogOwnerHint')}</p>
        </div>
        {draft.projects.map((project, index) => <section key={project.key} className={styles.grantPanel} aria-label={project.name}>
          <h3 className={css.groupHeading}>#{project.name}</h3>
          {project.description && <p className={css.notice}>{project.description}</p>}
          {project.owners.map((grant, i) => {
            const { handle } = choices[i]!
            const locked = saving || hasUnconfirmed || progress.grants.has(`${project.key}:${grant.key}`)
            const change = (patch: Partial<typeof grant>) => {
              updateProject(index, { owners: project.owners.map(item => item === grant ? { ...item, ...patch } : item) })
            }
            return <div className={styles.grant} key={grant.key}>
              <label>
                <input type="checkbox" checked={grant.selected} disabled={locked}
                  onChange={event => { change({ selected: event.target.checked }) }} />
                @{handle}
              </label>
              {grant.selected && <textarea className={css.textarea} rows={2} maxLength={2000} disabled={locked}
                value={grant.responsibility} aria-label={t('projectOwnerResponsibilityLabel', { handle })}
                placeholder={t('projectOwnerResponsibilityAddLabel')}
                onChange={event => { change({ responsibility: event.target.value }) }} />}
            </div>
          })}
        </section>)}
      </>}
      {changed && !saving && !failure && <p className={css.notice}>{t('templateDialogPartialFailure')}</p>}
    </div>
  </TeamEditorDialog>
}
