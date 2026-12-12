import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { Button, IconCloseOutlineRegular, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamSidebarProps } from './slots.ts'
import css from './create.module.css'

/** The sidebar owns the draft even though Modal renders into a document portal. */
export const SidebarEditorContext = createContext<(() => () => void) | undefined>(undefined)

/** Keep the saved identity and the form result visible while scrolling through independent actions. */
export function TeamEditorDialog({ open, onClose, title, avatar, subject, busy, error, submit, children, t }: {
  open: boolean
  onClose: () => void
  title: string
  avatar?: ReactNode
  subject?: string
  busy: boolean
  error: string | undefined
  submit: ReactNode
  children: ReactNode
  t: TeamSidebarProps['t']
}) {
  const onOpen = useContext(SidebarEditorContext)
  useEffect(() => {
    if (open) return onOpen?.()
  }, [open, onOpen])
  return <Modal open={open} headless title={title} onClose={onClose} className={css.editor!}>
    <header className={css.editorHeader}>
      {avatar}
      <h2 className={css.editorTitle}>{title}</h2>
      {subject && <span className={css.editorSubject} title={subject}>{subject}</span>}
      <Button className={css.close} aria-label={t('close')} onClick={onClose}>
        <IconCloseOutlineRegular size={14} />
      </Button>
    </header>
    <div className={css.editorBody}>{children}</div>
    <footer className={css.editorFooter}>
      {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      <div className={css.editorActions}>
        <Button variant="outline" disabled={busy} onClick={onClose}>{t('cancel')}</Button>
        {submit}
      </div>
    </footer>
  </Modal>
}

export function TeamEditorFields({ kind, name, description, disabled, onNameChange, onDescriptionChange, t }: {
  kind: 'agent' | 'project'
  name: string
  description: string
  disabled: boolean
  onNameChange: (value: string) => void
  onDescriptionChange: (value: string) => void
  t: TeamSidebarProps['t']
}) {
  return <>
    <label className={css.field}>
      <span>{t(kind === 'agent' ? 'agentName' : 'projectName')}</span>
      <Input className={css.input!} value={name} onChange={event => { onNameChange(event.target.value) }}
        disabled={disabled} data-modal-autofocus />
    </label>
    <label className={css.field}>
      <span>{t(kind === 'agent' ? 'agentDescription' : 'projectDescription')}{t('optionalSuffix')}</span>
      <textarea className={css.textarea} rows={2} value={description} disabled={disabled}
        placeholder={t(kind === 'agent' ? 'agentDescriptionPlaceholder' : 'projectDescriptionPlaceholder')}
        onChange={event => { onDescriptionChange(event.target.value) }} />
    </label>
  </>
}
