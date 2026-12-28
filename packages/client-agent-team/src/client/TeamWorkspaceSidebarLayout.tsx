import { useCallback, useRef, useState, type ReactNode, type Ref } from 'react'
import { IconAgentPresetOutlineRegular, IconChecklistOutlineRegular, IconChevronLeftOutlineMedium, IconChevronLeftOutlineRegular, IconListPenOutlineRegular, IconQueueOutlineRegular, IconSlidersTwoOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamSidebarProps } from './slots.ts'
import { SidebarEditorContext } from './TeamEditorDialog.tsx'
import css from './sidebar.module.css'

export type SidebarSection = 'projects' | 'agents'

/**
 * The quantity lives in the control's accessible name. The mark hangs off the icon so the wide card and the 36px rail
 * button put the same dot on the same corner.
 */
function InboxMark({ unread }: { readonly unread: number }) {
  return <span className={css.inboxMark}>
    <IconQueueOutlineRegular size={16} />
    {unread > 0 && <span className={css.inboxDot} data-team-inbox-dot aria-hidden="true" />}
  </span>
}

type SidebarLayoutProps = Pick<TeamSidebarProps, 'wide' | 'expandSidebar' | 'selectInbox' | 'selectBoard' | 'selectManager' | 'leaveTeam' | 't'> & {
  readonly inboxTotal: number
  readonly inboxLabel: string
  readonly inboxIsCurrent: boolean
  readonly boardIsCurrent: boolean
  readonly managerIsCurrent: boolean
  readonly onExpandSection: (section: SidebarSection) => void
  readonly workspaceSelector: ReactNode
  readonly panels: {
    readonly projectsRef: Ref<HTMLDivElement>
    readonly agentsRef: Ref<HTMLDivElement>
    readonly projects: ReactNode
    readonly agents: ReactNode
  } | undefined
}

// Only retain a collapsed panel while its editor is open. Modal's original focus target
// is hidden in this case, so closing returns to the corresponding rail button.
function usePanelEditor() {
  const [open, setOpen] = useState(false)
  const railButton = useRef<HTMLButtonElement>(null)
  const onOpen = useCallback(() => {
    setOpen(true)
    return () => {
      setOpen(false)
      railButton.current?.focus({ preventScroll: true })
    }
  }, [])
  return { open, railButton, onOpen }
}

export function TeamWorkspaceSidebarLayout({
  wide, expandSidebar, selectInbox, selectBoard, selectManager, leaveTeam, t,
  inboxTotal, inboxLabel, inboxIsCurrent, boardIsCurrent, managerIsCurrent, onExpandSection, workspaceSelector, panels,
}: SidebarLayoutProps) {
  const projects = usePanelEditor()
  const agents = usePanelEditor()
  const rail = !wide && (
    <nav className={css.railWorkspace} aria-label={t('workspaceSections')}>
      <Tooltip label={t('backToConversations')} side="right">
        <button type="button" className={css.railButton} aria-label={t('backToConversations')} data-team-action="leave" onClick={leaveTeam}>
          <IconChevronLeftOutlineRegular size={18} />
        </button>
      </Tooltip>
      <Tooltip label={inboxLabel} side="right">
        <button type="button" className={css.railButton} aria-label={inboxLabel} aria-current={inboxIsCurrent ? 'page' : undefined} onClick={() => { selectInbox(); expandSidebar() }}>
          <InboxMark unread={inboxTotal} />
        </button>
      </Tooltip>
      <Tooltip label={t('taskBoard')} side="right">
        <button type="button" className={css.railButton} aria-label={t('taskBoard')} aria-current={boardIsCurrent ? 'page' : undefined} onClick={() => { selectBoard(); expandSidebar() }}>
          <IconChecklistOutlineRegular size={16} />
        </button>
      </Tooltip>
      <span className={css.railDivider} aria-hidden="true" />
      <Tooltip label={t('teamManager')} side="right">
        <button type="button" className={css.railButton} aria-label={t('teamManager')} aria-current={managerIsCurrent ? 'page' : undefined} data-team-action="manager" onClick={() => { selectManager() }}>
          <IconSlidersTwoOutlineRegular size={16} />
        </button>
      </Tooltip>
      <Tooltip label={t('projects')} side="right">
        <button ref={projects.railButton} type="button" className={css.railButton} aria-label={t('projects')} onClick={() => { onExpandSection('projects') }}>
          <IconListPenOutlineRegular size={16} />
        </button>
      </Tooltip>
      <Tooltip label={t('agents')} side="right">
        <button ref={agents.railButton} type="button" className={css.railButton} aria-label={t('agents')} onClick={() => { onExpandSection('agents') }}>
          <IconAgentPresetOutlineRegular size={16} />
        </button>
      </Tooltip>
    </nav>
  )

  const browser = (wide || projects.open || agents.open) && <section hidden={!wide} className={wide ? css.workspaceBrowser : undefined} aria-label={t('workspaces')}>
    {/* Takes the New Session bar's slot, which the mode hides: directly under the shell's brand row in the same 38px slab. */}
    <button type="button" className={css.leaveCard} aria-label={t('backToConversations')} data-team-action="leave" onClick={leaveTeam}>
      <span className={css.leaveCardGroup}>
        <IconChevronLeftOutlineMedium size={14} className={css.leaveCardGlyph} />
        <span className={css.leaveCardLabel}>{t('backToConversations')}</span>
      </span>
    </button>
    {/* The Inbox crosses Workspaces, so it stands above the selector rather than inside its scope. */}
    <button type="button" className={css.inboxCard} aria-label={inboxLabel} aria-current={inboxIsCurrent ? 'page' : undefined} onClick={selectInbox}>
      <InboxMark unread={inboxTotal} />
      <span className={css.inboxCardLabel}>{t('inboxTitle')}</span>
    </button>
    {/* The Task board crosses Workspaces like the Inbox, so both stand above the scope divider. */}
    <button type="button" className={css.taskBoardCard} aria-label={t('taskBoard')} aria-current={boardIsCurrent ? 'page' : undefined} onClick={selectBoard}><span className={css.taskBoardGlyph}><IconChecklistOutlineRegular size={16} /></span><span className={css.inboxCardLabel}>{t('taskBoard')}</span></button>
    <div className={css.scopeDivider} aria-hidden="true" />
    {workspaceSelector}
    {/* Team manager belongs to the selected Workspace: each Workspace keeps its own management Session, cwd, and rules. */}
    <button type="button" className={css.taskBoardCard} aria-label={t('teamManager')} aria-current={managerIsCurrent ? 'page' : undefined} data-team-action="manager" onClick={() => { selectManager() }}><span className={css.taskBoardGlyph}><IconSlidersTwoOutlineRegular size={16} /></span><span className={css.inboxCardLabel}>{t('teamManager')}</span></button>
    {panels !== undefined && <div className={css.workspaceSection}>
      <div ref={panels.projectsRef}>
        <SidebarEditorContext.Provider value={projects.onOpen}>{panels.projects}</SidebarEditorContext.Provider>
      </div>
      <div ref={panels.agentsRef}>
        <SidebarEditorContext.Provider value={agents.onOpen}>{panels.agents}</SidebarEditorContext.Provider>
      </div>
    </div>}
  </section>
  return <>{rail}{browser}</>
}
