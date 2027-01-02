import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEY, TeamNavigation } from '../src/client/navigation.ts'
import { memoryStorage } from './bench/client-fixtures.tsx'

const storage = memoryStorage

describe('TeamNavigation', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', storage())
  })

  it('enters and leaves Team mode while preserving the selected Workspace', () => {
    const navigation = new TeamNavigation()
    const changes: string[] = []
    const off = navigation.subscribe(() => { changes.push(navigation.getSnapshot().mode) })

    navigation.actions().selectWorkspace('workspace:one' as never)
    navigation.actions().enterTeam()
    navigation.actions().leaveTeam()

    expect(navigation.getSnapshot()).toEqual({ mode: 'conversation', workspaceId: 'workspace:one' })
    expect(changes).toEqual(['conversation', 'team', 'conversation'])
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({
      mode: 'conversation', workspaceId: 'workspace:one',
    })
    off()
  })

  it('rehydrates the last Team location while ignoring unknown persisted fields', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      mode: 'team', workspaceId: 'workspace:old', projectRef: 'project:old',
      taskRef: 'task:old', threadRef: 'thread:old', taskNumber: 7, activeTab: 'inbox',
    }))
    const navigation = new TeamNavigation()
    expect(navigation.getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:old', projectRef: 'project:old',
      taskRef: 'task:old', threadRef: 'thread:old', taskNumber: 7,
    })

    navigation.actions().selectWorkspace('workspace:existing' as never)
    expect(navigation.getSnapshot()).toEqual({ mode: 'team', workspaceId: 'workspace:existing' })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({ mode: 'team', workspaceId: 'workspace:existing' })
  })

  it('reopens a Project page saved before Projects were renamed from Channels', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'team', workspaceId: 'workspace:old', channelRef: 'channel:old' }))
    expect(new TeamNavigation().getSnapshot()).toEqual({ mode: 'team', workspaceId: 'workspace:old', projectRef: 'project:old' })
  })

  it('persists Project and Thread location across a new navigation instance', () => {
    const navigation = new TeamNavigation()
    navigation.actions().selectWorkspace('workspace:one' as never)
    navigation.actions().enterTeam()
    navigation.actions().selectThread('thread:1' as never, 'project:1' as never, 'task:1' as never, 7)

    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      taskRef: 'task:1', threadRef: 'thread:1', taskNumber: 7,
    })
    expect(new TeamNavigation().getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      taskRef: 'task:1', threadRef: 'thread:1', taskNumber: 7,
    })
  })

  it.each([
    ['a Project', (navigation: TeamNavigation) => { navigation.actions().selectProject('project:1' as never) }],
    ['a Thread', (navigation: TeamNavigation) => { navigation.actions().selectThread('thread:1' as never, 'project:1' as never) }],
  ])('returns from %s to the overview when the current Workspace is picked again', (_name, open) => {
    const navigation = new TeamNavigation()
    navigation.actions().selectWorkspace('workspace:one' as never)
    navigation.actions().enterTeam()
    open(navigation)
    navigation.actions().selectWorkspace('workspace:one' as never)
    expect(navigation.getSnapshot()).toEqual({ mode: 'team', workspaceId: 'workspace:one' })
  })

  it('persists a taskless Thread with threadRef as the stable key', () => {
    const navigation = new TeamNavigation()
    navigation.actions().selectWorkspace('workspace:one' as never)
    navigation.actions().enterTeam()
    navigation.actions().selectThread('thread:plain' as never, 'project:1' as never)

    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      threadRef: 'thread:plain',
    })
    expect(new TeamNavigation().getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      threadRef: 'thread:plain',
    })
  })

  /**
   * The side panel is a navigation fact like any other, so one `selectDiscussion` has to survive a reload on its own and
   * the Project face around it must stay reachable. A Task covers the full page without erasing that face, so the two
   * can coexist in the snapshot.
   */
  it('persists an open discussion beside its Project and reopens it with its anchor', () => {
    const navigation = new TeamNavigation()
    navigation.actions().selectWorkspace('workspace:one' as never)
    navigation.actions().enterTeam()
    navigation.actions().selectDiscussion('thread:1' as never, 'project:1' as never, { anchor: 'unread' })

    expect(navigation.getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      discussionRef: 'thread:1', discussionAnchor: 'unread',
    })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      discussionRef: 'thread:1', discussionAnchor: 'unread',
    })
    // A reload lands on the same Project with the same discussion and the same aim inside it.
    expect(new TeamNavigation().getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      discussionRef: 'thread:1', discussionAnchor: 'unread',
    })

    // An Inbox row moves the seat and the destination in one step, because it reads across Workspaces.
    navigation.actions().selectDiscussion('thread:2' as never, 'project:2' as never, { workspaceId: 'workspace:two' as never, anchor: 'unread' })
    expect(navigation.getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:two', projectRef: 'project:2',
      discussionRef: 'thread:2', discussionAnchor: 'unread',
    })
    // Re-entering the same discussion from the Main stream retires a stale aim without closing the panel.
    navigation.actions().selectDiscussion('thread:2' as never, 'project:2' as never)
    expect(navigation.getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:two', projectRef: 'project:2', discussionRef: 'thread:2',
    })
    // A discussion is a Project face: a snapshot naming one without a Project cannot reopen.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'team', workspaceId: 'workspace:one', discussionRef: 'thread:1' }))
    expect(new TeamNavigation().getSnapshot()).toEqual({ mode: 'team', workspaceId: 'workspace:one' })
  })

  it('closes the discussion panel while keeping the Project page it was seated in', () => {
    const navigation = new TeamNavigation()
    navigation.actions().selectWorkspace('workspace:one' as never)
    navigation.actions().enterTeam()
    navigation.actions().selectDiscussion('thread:1' as never, 'project:1' as never, { anchor: 'unread' })

    const changes: string[] = []
    const off = navigation.subscribe(() => { changes.push(JSON.stringify(navigation.getSnapshot())) })
    navigation.actions().closeDiscussion()
    expect(navigation.getSnapshot()).toEqual({ mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1' })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({ mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1' })
    // Closing an already closed panel commits nothing.
    navigation.actions().closeDiscussion()
    expect(changes).toHaveLength(1)
    expect(new TeamNavigation().getSnapshot()).toEqual({ mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1' })
    off()
  })

  it('keeps the discussion under a same-Project Task page, across reload, and restores it on Back', () => {
    const navigation = new TeamNavigation()
    navigation.actions().selectWorkspace('workspace:one' as never)
    navigation.actions().enterTeam()
    navigation.actions().selectDiscussion('thread:1' as never, 'project:1' as never, { anchor: 'unread' })

    navigation.actions().selectThread('thread:9' as never, 'project:1' as never, 'task:9' as never, 9)
    const covered = {
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      discussionRef: 'thread:1', discussionAnchor: 'unread',
      threadRef: 'thread:9', taskRef: 'task:9', taskNumber: 9,
    }
    expect(navigation.getSnapshot()).toEqual(covered)
    // A reload lands on the Task page with the panel state underneath it, ready for Back.
    expect(new TeamNavigation().getSnapshot()).toEqual(covered)
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual(covered)
    navigation.actions().backToWorkspace()
    expect(navigation.getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      discussionRef: 'thread:1', discussionAnchor: 'unread',
    })
  })

  it('clears the discussion when a Task is entered from outside its Project, from another Task, or by promotion', () => {
    const open = (): TeamNavigation => {
      const navigation = new TeamNavigation()
      navigation.actions().selectWorkspace('workspace:one' as never)
      navigation.actions().enterTeam()
      navigation.actions().selectDiscussion('thread:1' as never, 'project:1' as never, { anchor: 'unread' })
      return navigation
    }
    // A sibling-Project Task carries no right to the panel the reader left behind.
    const crossProject = open()
    crossProject.actions().selectThread('thread:9' as never, 'project:2' as never, 'task:9' as never, 9)
    expect(crossProject.getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:2',
      threadRef: 'thread:9', taskRef: 'task:9', taskNumber: 9,
    })
    // A Task page is not the Project face: jumping to a second Task drops the panel state instead of stacking.
    const fromTask = open()
    fromTask.actions().selectThread('thread:9' as never, 'project:1' as never, 'task:9' as never, 9)
    fromTask.actions().selectThread('thread:10' as never, 'project:1' as never, 'task:10' as never, 10)
    expect(fromTask.getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      threadRef: 'thread:10', taskRef: 'task:10', taskNumber: 10,
    })
    // Promotion turns the discussion into the Task itself, so there is no separate panel to restore.
    const promoted = open()
    promoted.actions().selectThread('thread:1' as never, 'project:1' as never, 'task:1' as never, 1, { preserveDiscussion: false })
    expect(promoted.getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      threadRef: 'thread:1', taskRef: 'task:1', taskNumber: 1,
    })
  })

  it('leaves the discussion behind for every other Team face', () => {
    const open = (): TeamNavigation => {
      const navigation = new TeamNavigation()
      navigation.actions().selectWorkspace('workspace:one' as never)
      navigation.actions().enterTeam()
      navigation.actions().selectDiscussion('thread:1' as never, 'project:1' as never, { anchor: 'unread' })
      return navigation
    }
    const faces: Array<[string, (navigation: TeamNavigation) => void, object]> = [
      ['Project', navigation => { navigation.actions().selectProject('project:2' as never) }, { projectRef: 'project:2' }],
      ['Workspace', navigation => { navigation.actions().selectWorkspace('workspace:two' as never) }, { workspaceId: 'workspace:two' }],
      ['Inbox', navigation => { navigation.actions().selectInbox() }, { inbox: true }],
      ['Board', navigation => { navigation.actions().selectBoard() }, { board: true }],
    ]
    for (const [face, step, expected] of faces) {
      const navigation = open()
      step(navigation)
      const snapshot = navigation.getSnapshot()
      expect(snapshot.discussionRef, face).toBeUndefined()
      expect(snapshot.discussionAnchor, face).toBeUndefined()
      expect(snapshot, face).toMatchObject(expected)
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).not.toHaveProperty('discussionRef', 'thread:1')
    }
  })

  it('ignores malformed and incomplete persisted state', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      threadRef: 'thread:plain',
    }))
    expect(new TeamNavigation().getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      threadRef: 'thread:plain',
    })

    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      taskRef: 'task:orphaned', taskNumber: 7,
    }))
    expect(new TeamNavigation().getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
    })

    localStorage.setItem(STORAGE_KEY, '{broken')
    expect(new TeamNavigation().getSnapshot()).toEqual({ mode: 'conversation' })
  })

  it('overlays a runtime-only Member Session without losing the Team location', () => {
    const navigation = new TeamNavigation()
    navigation.actions().selectWorkspace('workspace:one' as never)
    navigation.actions().enterTeam()
    navigation.actions().selectThread('thread:1' as never, 'project:1' as never, 'task:1' as never, 7)
    navigation.actions().enterMemberSession('session:builder' as never, 'session:return' as never)

    expect(navigation.getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      taskRef: 'task:1', threadRef: 'thread:1', taskNumber: 7,
      memberSessionId: 'session:builder', returnToSessionId: 'session:return',
    })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      taskRef: 'task:1', threadRef: 'thread:1', taskNumber: 7,
    })
    expect(new TeamNavigation().getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1',
      taskRef: 'task:1', threadRef: 'thread:1', taskNumber: 7,
    })
  })

  it('keeps the original return target when another Member is selected', () => {
    const navigation = new TeamNavigation()
    navigation.actions().enterTeam()
    navigation.actions().enterMemberSession('session:builder' as never, 'session:return' as never)
    // While the Member view is open the shell current session is the Member's
    // own, so re-entering without a fresh target must not steal the return.
    navigation.actions().enterMemberSession('session:reviewer' as never)

    expect(navigation.getSnapshot()).toEqual({
      mode: 'team', memberSessionId: 'session:reviewer', returnToSessionId: 'session:return',
    })
  })

  it('closes the Member view on any explicit Team navigation or the exit action', () => {
    const reopen = (navigation: TeamNavigation): void => {
      navigation.actions().enterTeam()
      navigation.actions().enterMemberSession('session:builder' as never, 'session:return' as never)
    }
    const steps: Array<(navigation: TeamNavigation) => void> = [
      navigation => { navigation.actions().selectWorkspace('workspace:two' as never) },
      navigation => { navigation.actions().selectProject('project:2' as never) },
      navigation => { navigation.actions().selectThread('thread:9' as never) },
      // The Inbox entry is Team navigation too, and the one face an Agent
      // overlay can be opened from: asking for the page closes the overlay.
      navigation => { navigation.actions().selectInbox() },
      navigation => { navigation.actions().backToWorkspace() },
      navigation => { navigation.actions().enterTeam() },
      navigation => { navigation.actions().exitMemberSession() },
    ]
    for (const step of steps) {
      const navigation = new TeamNavigation()
      reopen(navigation)
      step(navigation)
      const snapshot = navigation.getSnapshot()
      expect(snapshot.memberSessionId).toBeUndefined()
      expect(snapshot.returnToSessionId).toBeUndefined()
      expect(snapshot.mode).toBe('team')
    }
  })

  it('persists only the manager destination, never its Session or ordinary return target', () => {
    const navigation = new TeamNavigation()
    navigation.actions().enterTeam()
    navigation.actions().selectManager('session:return' as never)
    navigation.actions().resolveManagerSession('session:manager' as never)

    expect(navigation.getSnapshot()).toEqual({
      mode: 'team', manager: true, managerSessionId: 'session:manager', returnToSessionId: 'session:return',
    })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({ mode: 'team', manager: true })
    expect(new TeamNavigation().getSnapshot()).toEqual({ mode: 'team', manager: true })

    navigation.actions().leaveTeam()
    expect(navigation.getSnapshot()).toEqual({ mode: 'conversation' })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({ mode: 'conversation' })
  })

  it('makes Member and manager views exclusive without losing the original return Session', () => {
    const navigation = new TeamNavigation()
    navigation.actions().enterTeam()
    navigation.actions().enterMemberSession('session:builder' as never, 'session:return' as never)
    navigation.actions().selectManager()
    navigation.actions().resolveManagerSession('session:manager' as never)

    expect(navigation.getSnapshot()).toEqual({
      mode: 'team', manager: true, managerSessionId: 'session:manager', returnToSessionId: 'session:return',
    })

    navigation.actions().enterMemberSession('session:reviewer' as never)
    expect(navigation.getSnapshot()).toEqual({
      mode: 'team', memberSessionId: 'session:reviewer', returnToSessionId: 'session:return',
    })
  })

  it('closes the manager view on explicit Team navigation and ignores a late Host resolution', () => {
    const navigation = new TeamNavigation()
    navigation.actions().enterTeam()
    navigation.actions().selectManager('session:return' as never)
    navigation.actions().selectInbox()
    navigation.actions().resolveManagerSession('session:late' as never)

    expect(navigation.getSnapshot()).toEqual({ mode: 'team', inbox: true })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({ mode: 'team', inbox: true })
  })

  it('drops a pending Member draft when the Workspace changes before Manager opens', () => {
    const navigation = new TeamNavigation()
    navigation.actions().enterTeam()
    navigation.actions().selectManager(undefined, 'w1' as never, 'adjust @alice')
    expect(navigation.getSnapshot().managerDraftPrompt).toBe('adjust @alice')
    expect(localStorage.getItem(STORAGE_KEY)).not.toContain('@alice')
    navigation.actions().selectWorkspace('w2' as never)
    expect(navigation.getSnapshot().managerDraftPrompt).toBeUndefined()
  })

  it('switches to the new Workspace manager Session when changing Workspace while in manager mode', () => {
    const navigation = new TeamNavigation()
    navigation.actions().enterTeam()
    navigation.actions().selectWorkspace('w1' as never)
    navigation.actions().selectManager('session:return' as never)
    navigation.actions().resolveManagerSession('session:manager-w1' as never, undefined, 'w1' as never)

    // Switching to another Workspace keeps manager mode and the original return target, clearing only the old Session id.
    navigation.actions().selectWorkspace('w2' as never)
    expect(navigation.getSnapshot()).toEqual({
      mode: 'team', workspaceId: 'w2', manager: true, returnToSessionId: 'session:return',
    })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({ mode: 'team', workspaceId: 'w2', manager: true })

    // Re-selecting the same Workspace exits manager mode to show that Workspace's overview.
    navigation.actions().selectWorkspace('w2' as never)
    expect(navigation.getSnapshot()).toEqual({ mode: 'team', workspaceId: 'w2' })
  })

  it('re-resolves the runtime manager Session and strips runtime-only managerDraftPrompt after Back and Forward', () => {
    const navigation = new TeamNavigation()
    navigation.actions().enterTeam()
    navigation.actions().selectManager('session:return' as never, undefined, 'Adjust tools for @alice')
    navigation.actions().resolveManagerSession('session:manager' as never)

    navigation.actions().back()
    expect(navigation.getSnapshot()).toEqual({ mode: 'team' })
    navigation.actions().forward()
    expect(navigation.getSnapshot()).toEqual({ mode: 'team', manager: true })
    expect(navigation.getSnapshot().managerDraftPrompt).toBeUndefined()
    expect(new TeamNavigation().getSnapshot()).toEqual({ mode: 'team', manager: true })
  })

  it('opens the Inbox page as a durable location that Project and Thread faces replace', () => {
    const navigation = new TeamNavigation()
    navigation.actions().selectWorkspace('workspace:one' as never)
    navigation.actions().enterTeam()
    navigation.actions().selectInbox()
    expect(navigation.getSnapshot()).toEqual({ mode: 'team', workspaceId: 'workspace:one', inbox: true })
    // The Inbox position is a navigation fact, not an unread fact: a reload reopens the page.
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({ mode: 'team', workspaceId: 'workspace:one', inbox: true })
    expect(new TeamNavigation().getSnapshot()).toEqual({ mode: 'team', workspaceId: 'workspace:one', inbox: true })
    // Re-selecting the open page spams nobody.
    navigation.actions().selectInbox()
    expect(navigation.getSnapshot()).toEqual({ mode: 'team', workspaceId: 'workspace:one', inbox: true })

    // Selecting a Thread from a row clears the Inbox face; Back then lands on
    // that Thread's Project — the Inbox is never pushed onto the back path.
    navigation.actions().selectThread('thread:1' as never, 'project:1' as never)
    expect(navigation.getSnapshot()).toEqual({ mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1', threadRef: 'thread:1' })
    navigation.actions().backToWorkspace()
    expect(navigation.getSnapshot()).toEqual({ mode: 'team', workspaceId: 'workspace:one', projectRef: 'project:1' })

    // A Project or Workspace selection leaves the Inbox face as well.
    navigation.actions().selectInbox()
    navigation.actions().selectProject('project:2' as never)
    expect(navigation.getSnapshot().inbox).toBeUndefined()
    navigation.actions().selectInbox()
    navigation.actions().selectWorkspace('workspace:two' as never)
    expect(navigation.getSnapshot()).toEqual({ mode: 'team', workspaceId: 'workspace:two' })
  })

})
