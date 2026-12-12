import { useId, useState, type ReactNode } from 'react'
import { IconChevronDownOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import css from './team-settings.module.css'

/** Leave collapsed forms mounted. The shared settings form discards its draft on unmount. */
export function SettingsGroup({ title, summary, status, children, ...attributes }: {
  title: string
  summary: ReactNode
  status?: string | undefined
  children?: ReactNode
}) {
  const headingId = useId()
  const bodyId = useId()
  const [open, setOpen] = useState(false)
  const label = <span id={headingId} className={css.title}>{title}</span>
  return <section {...attributes} className={css.group} aria-labelledby={headingId}>
    {children === undefined
      ? <div className={css.groupRow}>
          {label}
          <span className={css.summary}>{summary}</span>
        </div>
      : <>
          <button type="button" className={css.groupRow} aria-expanded={open} aria-controls={bodyId}
            onClick={() => { setOpen(value => !value) }}>
            {label}
            <span className={css.summary}>
              {!open && status && <span className={css.draftStatus}>{status}</span>}
              {!open && status && summary && <span className={css.summaryDot} aria-hidden>·</span>}
              {summary && <span>{summary}</span>}
            </span>
            <span className={css.chevron} aria-hidden><IconChevronDownOutlineRegular size={14} /></span>
          </button>
          <div id={bodyId} hidden={!open} className={css.groupBody}>{children}</div>
        </>}
  </section>
}
