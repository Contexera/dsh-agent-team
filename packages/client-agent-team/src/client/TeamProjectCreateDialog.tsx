import type { FormEvent } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamSidebarProps } from './slots.ts'
import { TeamEditorDialog, TeamEditorFields } from './TeamEditorDialog.tsx'
import createCss from './create.module.css'

export function TeamProjectCreateDialog({ open, name, description, mutating, error, onClose, onSubmit, onNameChange, onDescriptionChange, t }: {
  readonly open: boolean
  readonly name: string
  readonly description: string
  readonly mutating: boolean
  readonly error: string | undefined
  readonly onClose: () => void
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>
  readonly onNameChange: (value: string) => void
  readonly onDescriptionChange: (value: string) => void
  readonly t: TeamSidebarProps['t']
}) {
  return <TeamEditorDialog
    open={open}
    onClose={onClose}
    title={t('addProject')}
    busy={mutating}
    error={error}
    t={t}
    submit={<Button type="submit" form="team-project-create-form" variant="primary" disabled={mutating || name.trim() === ''}>{mutating ? t('creatingProject') : t('createProject')}</Button>}
  >
    <form id="team-project-create-form" className={createCss.form} onSubmit={event => { void onSubmit(event) }}>
      <TeamEditorFields kind="project" name={name} description={description} disabled={mutating} t={t}
        onNameChange={onNameChange}
        onDescriptionChange={onDescriptionChange} />
    </form>
  </TeamEditorDialog>
}
