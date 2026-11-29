import { useRef, useState } from 'react'
import type { AgentTeamClientMemberStatus, AgentTeamMemberId, AgentTeamProject } from '@contexera/dsh-agent-team/types'
import { Button, IconArchiveOutlineRegular, IconEditOutlineRegular, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamSidebarProps } from './slots.ts'
import { mintRequestId } from './requests.ts'
import { TeamProjectOwners } from './TeamProjectOwners.tsx'
import { TeamRowMenu } from './TeamRowMenu.tsx'
import { useEditDialogSave } from './team-dialog-save.ts'
import createCss from './create.module.css'
import css from './sidebar.module.css'

export function ProjectRow({ project, members, ownerIds, responsibilities, addProjectOwner, removeProjectOwner, updateProjectOwner, humanIdentity, selected, updateProject, archiveProject, onCommitted, onEditCommitted, selectProject, t }: {
  readonly project: AgentTeamProject
  readonly members: readonly AgentTeamClientMemberStatus[]
  readonly ownerIds: ReadonlySet<AgentTeamMemberId>
  readonly responsibilities: ReadonlyMap<AgentTeamMemberId, string>
  readonly addProjectOwner: TeamSidebarProps['addProjectOwner']
  readonly removeProjectOwner: TeamSidebarProps['removeProjectOwner']
  readonly updateProjectOwner: TeamSidebarProps['updateProjectOwner']
  readonly humanIdentity: TeamSidebarProps['humanIdentity']
  readonly selected: boolean
  readonly updateProject: TeamSidebarProps['updateProject']
  readonly archiveProject: TeamSidebarProps['archiveProject']
  readonly onCommitted: () => Promise<void> | void
  readonly onEditCommitted: () => Promise<void> | void
  readonly selectProject: TeamSidebarProps['selectProject']
  readonly t: TeamSidebarProps['t']
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [rowAlert, setRowAlert] = useState<string>()
  const selectRef = useRef<HTMLButtonElement>(null)
  const archive = async (): Promise<void> => {
    try {
      const result = await archiveProject({
        requestId: mintRequestId(),
        workspaceId: project.workspaceId,
        projectRef: project.projectRef,
      })
      await onCommitted()
      if (!result.ok) {
        setRowAlert(t('archiveProjectFailed', { message: result.error.message }))
      }
    } catch (cause) {
      setRowAlert(t('archiveProjectFailed', { message: cause instanceof Error ? cause.message : String(cause) }))
    }
  }
  return (
    <>
      <article className={css.projectRow} data-team-project-row={project.projectRef} data-menu-open={menuOpen || undefined} aria-current={selected ? 'page' : undefined}>
        <button ref={selectRef} type="button" className={css.projectSelect} aria-label={`# ${project.name}`} onClick={() => { selectProject(project.projectRef) }}>
          <strong className={css.projectName}># {project.name}</strong>
        </button>
        <span className={css.rowMenu}>
          <TeamRowMenu
            label={t('actionsProject', { name: project.name })}
            items={[
              { id: 'edit', label: t('editProject'), icon: <IconEditOutlineRegular /> },
              { id: 'archive', label: t('archiveProject'), icon: <IconArchiveOutlineRegular size={16} />, danger: true },
            ]}
            onSelect={(id) => {
              if (id === 'edit') {
                selectRef.current?.focus({ preventScroll: true })
                setEditing(true)
              } else setArchiving(true)
            }}
            onOpenChange={setMenuOpen}
          />
        </span>
      </article>
      {rowAlert !== undefined && <div className={css.rowAlert} role="alert">{rowAlert}</div>}
      {archiving && (
        <Modal
          open
          onClose={() => { setArchiving(false) }}
          title={t('archiveProjectTitle', { name: project.name })}
          closeLabel={t('close')}
          contentClassName={createCss.dialogContent!}
          footer={<>
            <Button variant="outline" onClick={() => { setArchiving(false) }}>{t('cancel')}</Button>
            <Button variant="primary" onClick={() => { setArchiving(false); void archive() }}>{t('archiveProjectConfirm')}</Button>
          </>}
        >
          <p className={createCss.error}>{t('archiveProjectNotice', { name: project.name })}</p>
        </Modal>
      )}
      {editing && (
        <ProjectEditorDialog
          project={project}
          members={members}
          ownerIds={ownerIds}
          responsibilities={responsibilities}
          addProjectOwner={addProjectOwner}
          removeProjectOwner={removeProjectOwner}
          updateProjectOwner={updateProjectOwner}
          humanIdentity={humanIdentity}
          updateProject={updateProject}
          onCommitted={onEditCommitted}
          onClose={() => { setEditing(false) }}
          t={t}
        />
      )}
    </>
  )
}

function ProjectEditorDialog({ project, members, ownerIds, responsibilities, addProjectOwner, removeProjectOwner, updateProjectOwner, humanIdentity, updateProject, onCommitted, onClose, t }: {
  readonly project: AgentTeamProject
  readonly members: readonly AgentTeamClientMemberStatus[]
  readonly ownerIds: ReadonlySet<AgentTeamMemberId>
  readonly responsibilities: ReadonlyMap<AgentTeamMemberId, string>
  readonly addProjectOwner: TeamSidebarProps['addProjectOwner']
  readonly removeProjectOwner: TeamSidebarProps['removeProjectOwner']
  readonly updateProjectOwner: TeamSidebarProps['updateProjectOwner']
  readonly humanIdentity: TeamSidebarProps['humanIdentity']
  readonly updateProject: TeamSidebarProps['updateProject']
  readonly onCommitted: () => Promise<void> | void
  readonly onClose: () => void
  readonly t: TeamSidebarProps['t']
}) {
  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState(project.description)
  const { saving, error, save, invalidate } = useEditDialogSave({
    save: updateProject,
    onCommitted,
    onClose,
  })

  const dirty = name.trim() !== project.name || description.trim() !== project.description
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const normalizedName = name.trim()
    const normalizedDescription = description.trim()
    if (saving || !dirty || normalizedName === '') return
    await save(previous => previous !== undefined && previous.projectRef === project.projectRef
      && previous.name === normalizedName && previous.description === normalizedDescription ? previous : {
      requestId: mintRequestId(),
      workspaceId: project.workspaceId,
      projectRef: project.projectRef,
      name: normalizedName,
      description: normalizedDescription,
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('editProject')}
      description={`# ${project.name}`}
      closeLabel={t('close')}
      contentClassName={createCss.dialogContent!}
      footer={<><Button variant="outline" disabled={saving} onClick={onClose}>{t('cancel')}</Button><Button type="submit" form="team-project-edit-form" variant="primary" disabled={saving || !dirty || name.trim() === ''}>{saving ? t('editSaving') : t('editSave')}</Button></>}
    >
      <form id="team-project-edit-form" className={createCss.form} onSubmit={event => { void submit(event) }}>
        <label className={createCss.field}>
          <span>{t('projectName')}</span>
          <Input className={createCss.input!} value={name} onChange={event => { setName(event.target.value); invalidate() }} disabled={saving} data-modal-autofocus />
        </label>
        <label className={createCss.field}>
          <span>{t('projectDescription')}{t('optionalSuffix')}</span>
          <Input className={createCss.input!} value={description} placeholder={t('agentDescriptionPlaceholder')} onChange={event => { setDescription(event.target.value); invalidate() }} disabled={saving} />
        </label>
        {error !== undefined && <p className={createCss.error} role="alert">{error}</p>}
      </form>
      <TeamProjectOwners
        project={project}
        members={members}
        ownerIds={ownerIds}
        responsibilities={responsibilities}
        addProjectOwner={addProjectOwner}
        removeProjectOwner={removeProjectOwner}
        updateProjectOwner={updateProjectOwner}
        humanIdentity={humanIdentity}
        onCommitted={onCommitted}
        t={t}
      />
    </Modal>
  )
}
