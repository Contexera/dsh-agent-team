import { useId } from 'react'
import { Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import { setChatStyleEnabled, useChatStyle } from './chat-style.ts'
import type { TeamSettingsProps } from './TeamSettingsSection.tsx'
import css from './team-settings.module.css'

/**
 * The chat-style switch: one reader preference, written through the local store rather
 * than the Host row, because it changes only how this browser paints the timeline.
 * @param props - the page's locale reader.
 * @returns the group heading and its toggle row.
 */
export function ChatStyleSettings(props: { t: TeamSettingsProps['t'] }) {
  const { t } = props
  const enabled = useChatStyle()
  const headingId = useId()
  return <section className={css.context} aria-labelledby={headingId} data-chat-style-settings>
    <h3 className={css.groupHeading} id={headingId}>{t('chatStyleTitle')}</h3>
    <div className={css.row}>
      <div className={css.rowText}>
        <div className={css.title}>{t('chatStyleEnabled')}</div>
        <div className={css.desc}>{t('chatStyleEnabledHint')}</div>
      </div>
      <div className={css.controls}>
        <Switch
          checked={enabled}
          label={t('chatStyleEnabled')}
          onChange={(next) => { setChatStyleEnabled(next) }}
        />
      </div>
    </div>
  </section>
}
