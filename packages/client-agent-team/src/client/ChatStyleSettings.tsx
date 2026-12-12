import { Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import { setChatStyleEnabled, useChatStyle } from './chat-style.ts'
import type { TeamSettingsProps } from './TeamSettingsSection.tsx'
import css from './team-settings.module.css'

export function ChatStyleSettings(props: { t: TeamSettingsProps['t'] }) {
  const { t } = props
  const enabled = useChatStyle()
  return <div className={css.row} data-chat-style-settings>
    <div className={css.rowText}>
      <div className={css.title}>{t('chatStyleTitle')}</div>
      <div className={css.desc}>{t('chatStyleEnabledHint')}</div>
    </div>
    <Switch checked={enabled} label={t('chatStyleTitle')} onChange={setChatStyleEnabled} />
  </div>
}
