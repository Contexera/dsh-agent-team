import type { FormEvent } from 'react'
import { Button, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamSidebarProps } from './slots.ts'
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
  return <Modal
    open={open}
    onClose={onClose}
    title={t('addProject')}
    closeLabel={t('close')}
    contentClassName={createCss.dialogContent!}
    footer={<><Button variant="outline" disabled={mutating} onClick={onClose}>{t('cancel')}</Button><Button type="submit" form="team-project-create-form" variant="primary" disabled={mutating || name.trim() === ''}>{mutating ? t('creatingProject') : t('createProject')}</Button></>}
  >
    <form id="team-project-create-form" className={createCss.form} onSubmit={event => { void onSubmit(event) }}>
      <label className={createCss.field}><span>{t('projectName')}</span><Input className={createCss.input!} value={name} disabled={mutating} autoFocus onChange={event => { onNameChange(event.target.value) }} /></label>
      <label className={createCss.field}><span>{t('projectDescription')}{t('optionalSuffix')}</span><Input className={createCss.input!} value={description} placeholder={t('agentDescriptionPlaceholder')} disabled={mutating} onChange={event => { onDescriptionChange(event.target.value) }} /></label>
      {error !== undefined && <p className={createCss.error} role="alert">{error}</p>}
    </form>
  </Modal>
}
