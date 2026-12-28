import { useRef, useSyncExternalStore } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Menu, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TeamNavigation } from './navigation.ts'
import { TeamManagerSessionAction } from './TeamManagerSessionAction.tsx'
import type { AgentTeamNewManagerSessionRequest } from '@contexera/dsh-agent-team/types'

interface ManagerHeroWorkspaceProps extends PropsRuntime<'conversation.hero.workspace'> {
  readonly navigation: TeamNavigation
}

/**
 * Replaces the shipped blank-Session Workspace picker while a manager Session
 * is displayed. In Team manager mode, picking another Workspace switches to
 * that Workspace's own manager Session instead of dropping into an ordinary
 * blank Session; on retired manager history viewed in ordinary mode, no picker
 * opens.
 */
function TeamManagerHeroWorkspace({ open, anchorRef, selectedId, onClose, useWorkspaces, navigation }: ManagerHeroWorkspaceProps) {
  const absentAnchor = useRef<HTMLElement>(null)
  const navigationState = useSyncExternalStore(navigation.subscribe, navigation.getSnapshot, navigation.getSnapshot)
  const workspaces = useWorkspaces(state => state.items)
  if (navigationState.manager !== true) return null
  const items: MenuEntry[] = workspaces.map(workspace => ({
    id: workspace.workspaceId,
    label: workspace.title,
  }))
  return <Menu
    open={open && items.length > 0}
    anchor={null}
    items={items}
    selectedId={selectedId ?? navigationState.workspaceId}
    onSelect={id => {
      onClose()
      if (id !== navigationState.workspaceId) navigation.actions().selectWorkspace(id as WorkspaceId)
    }}
    onClose={onClose}
    side="bottom"
    portal
    anchorRef={anchorRef ?? absentAnchor}
  />
}

/** Temporary replacements for the fixed manager composition, not authorization controls. */
export function registerManagerChrome(
  ctx: ClientContext,
  navigation: TeamNavigation,
  newManagerSession: (expectedSessionId: AgentTeamNewManagerSessionRequest['expectedSessionId']) => Promise<void>,
): () => void {
  const sessions = ctx.sessions as unknown as ISessions
  const classified = new Map<SessionId, boolean>()
  let disposers: readonly (() => void)[] = []
  let active = true
  let requested: SessionId | undefined

  const reconcile = (): void => {
    const current = Object.values(sessions.list.getSnapshot().byId)
      .find(session => (session.retainedBy.mainView ?? 0) > 0)?.id
    const snapshot = navigation.getSnapshot()
    const manager = current !== undefined && (classified.get(current) === true
      || (snapshot.manager === true && snapshot.managerSessionId === current))
    if (manager && disposers.length === 0) {
      const replace = (name: 'conversation.hero.agentPreset' | 'conversation.input.permission'): (() => void) =>
        ctx.slots.inject(name, () => ctx.slots.register({ name, priority: -200 }, (() => null) as never))
      const workspacePicker = ctx.slots.inject('conversation.hero.workspace', () => ctx.slots.register({
        name: 'conversation.hero.workspace', priority: -200,
        inject: () => ({ navigation }),
      }, TeamManagerHeroWorkspace as never))
      // The lowest-priority entry wins each cell. Waiting for the declaration
      // also covers optional preset plugins that mount after this controller.
      const action = ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
        name: 'conversation.session.header.actions', id: 'agent-preset', priority: -200, order: -10,
        locale: 'team',
        inject: () => ({ navigation, newManagerSession }),
      }, TeamManagerSessionAction as never))
      disposers = [replace('conversation.hero.agentPreset'), replace('conversation.input.permission'), workspacePicker, action]
    } else if (!manager) {
      for (const dispose of disposers) dispose()
      disposers = []
    }
    if (current === undefined || current === requested || classified.has(current)) return
    requested = current
    void ctx.remote.agentTeam.sessionOwnership({ sessionIds: [current] }).then(response => {
      if (!active || !response.ok) return
      const isManager = response.value.some(entry => entry.sessionId === current && entry.kind === 'manager')
      classified.set(current, isManager)
      if (isManager) reconcile()
    }, () => {
      // Presentation failure is non-authoritative; Host policy remains intact.
    })
  }
  const unsubscribeSessions = sessions.list.subscribe(reconcile)
  const unsubscribeNavigation = navigation.subscribe(reconcile)
  reconcile()
  return () => {
    active = false
    unsubscribeSessions()
    unsubscribeNavigation()
    for (const dispose of disposers) dispose()
  }
}
