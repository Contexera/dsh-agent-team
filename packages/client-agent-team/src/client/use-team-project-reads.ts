import { useCallback, useEffect, useRef, useState } from 'react'
import type { AgentTeamClientMemberStatus, AgentTeamInbox, AgentTeamProjectRef, AgentTeamSubscriptionListEntry,
  AgentTeamTaskBoard, AgentTeamThreadRef, AgentTeamView,
} from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { TeamConversationProps } from './slots.ts'

const FINISHED_PAGE = 5
const EXPANDED_FINISHED_LIMIT = 100

type ProjectReads = Pick<TeamConversationProps, 'loadProjects' | 'loadTaskBoard' | 'loadSubscriptions' | 'subscribeChanges' | 'loadMembers' | 'loadInbox'> & {
  readonly workspaceId: WorkspaceId
  readonly projectRef: AgentTeamProjectRef
  readonly subscriptionsActive?: boolean
}

/** Fresh window is authoritative for every Message it covers; older loaded Messages are retained. */
function mergeProjectView(current: AgentTeamView, fresh: AgentTeamView): AgentTeamView {
  // An empty window's cursor is the request default, not a loaded boundary, so it must not cap the fresh one.
  if (current.items.length === 0) return fresh
  const freshRefs = new Set(fresh.items.map(item => item.message.messageRef))
  const items = [...current.items.filter(item => !freshRefs.has(item.message.messageRef)), ...fresh.items]
    .sort((left, right) => left.message.sequence - right.message.sequence)
  return {
    ...fresh,
    items,
    cursor: Math.min(fresh.cursor, current.cursor),
    hasMore: fresh.hasMore || current.cursor < fresh.cursor,
  }
}

function applyInboxRead(
  previous: ReadonlyMap<AgentTeamThreadRef, number>,
  result: RemoteResult<AgentTeamInbox>,
): ReadonlyMap<AgentTeamThreadRef, number> {
  // A failed read is not a report that every Thread was read.
  if (!result.ok) return previous
  return new Map(result.value.items.filter(item => item.unreadCount > 0).map(item => [item.thread.threadRef, item.unreadCount]))
}

export function useTeamProjectReads({ workspaceId, projectRef, subscriptionsActive = false, loadProjects, loadTaskBoard, loadSubscriptions, subscribeChanges, loadMembers, loadInbox }: ProjectReads) {
  const [view, setView] = useState<AgentTeamView>()
  const [taskBoard, setTaskBoard] = useState<AgentTeamTaskBoard>()
  const [members, setMembers] = useState<readonly AgentTeamClientMemberStatus[]>([])
  const [unreadByThread, setUnreadByThread] = useState<ReadonlyMap<AgentTeamThreadRef, number>>(new Map())
  const [loadError, setLoadError] = useState<string>()
  const [loading, setLoading] = useState(true)
  // Change listeners keep the opening render's closure, so read the current page depth from a ref.
  const [finishedLimit, setFinishedLimit] = useState(FINISHED_PAGE)
  const finishedLimitRef = useRef(FINISHED_PAGE)
  const [expandingFinished, setExpandingFinished] = useState(false)
  const [subscriptions, setSubscriptions] = useState<readonly AgentTeamSubscriptionListEntry[]>()
  const [subscriptionsLoading, setSubscriptionsLoading] = useState(true)
  const [subscriptionsError, setSubscriptionsError] = useState<string>()
  // Background subscription reads keep the last loaded rows on screen.
  const hasLoadedSubscriptions = useRef(false)
  const subscriptionsActiveRef = useRef(subscriptionsActive)
  subscriptionsActiveRef.current = subscriptionsActive
  const mountedRef = useRef(false)
  const hasLoadedProject = useRef(false)
  const refreshSequenceRef = useRef(0)
  const subscriptionSequenceRef = useRef(0)

  const handlePanelRead = useCallback((read: AgentTeamThreadRef): void => {
    setUnreadByThread(current => {
      if (!current.has(read)) return current
      const next = new Map(current)
      next.delete(read)
      return next
    })
  }, [])

  const expandFinished = async (): Promise<void> => {
    if (expandingFinished) return
    setExpandingFinished(true)
    try {
      const result = await loadTaskBoard({ workspaceId, projectRef, finishedLimit: EXPANDED_FINISHED_LIMIT })
      if (!mountedRef.current) return
      if (!result.ok) { setLoadError(result.error.message); return }
      finishedLimitRef.current = EXPANDED_FINISHED_LIMIT
      setFinishedLimit(EXPANDED_FINISHED_LIMIT)
      setTaskBoard(result.value)
    } catch (cause) {
      if (mountedRef.current) setLoadError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      if (mountedRef.current) setExpandingFinished(false)
    }
  }

  const refreshSubscriptions = async (clearError = false): Promise<void> => {
    if (!mountedRef.current) return
    const sequence = subscriptionSequenceRef.current + 1
    subscriptionSequenceRef.current = sequence
    if (!hasLoadedSubscriptions.current) setSubscriptionsLoading(true)
    if (clearError) setSubscriptionsError(undefined)
    try {
      const result = await loadSubscriptions({ workspaceId, projectRef })
      if (!mountedRef.current || sequence !== subscriptionSequenceRef.current) return
      if (result.ok) {
        setSubscriptions(result.value.entries)
        setSubscriptionsError(undefined)
        hasLoadedSubscriptions.current = true
      } else {
        setSubscriptionsError(result.error.message)
      }
    } catch (cause) {
      if (mountedRef.current && sequence === subscriptionSequenceRef.current) {
        setSubscriptionsError(cause instanceof Error ? cause.message : String(cause))
      }
    } finally {
      if (mountedRef.current && sequence === subscriptionSequenceRef.current) setSubscriptionsLoading(false)
    }
  }

  const refresh = async (clearError = false) => {
    if (!mountedRef.current) return false
    const sequence = refreshSequenceRef.current + 1
    refreshSequenceRef.current = sequence
    const finishedLimit = finishedLimitRef.current
    if (!hasLoadedProject.current) setLoading(true)
    if (clearError) setLoadError(undefined)
    try {
      const [loaded, loadedTaskBoard, loadedMembers, loadedInbox] = await Promise.all([
        loadProjects({ workspaceId, projectRef, direction: 'before', topLevelOnly: true, includeActivities: false, limit: 20 }),
        loadTaskBoard({ workspaceId, projectRef, finishedLimit }),
        loadMembers({ workspaceId }),
        // The Host Inbox is the authority for unread; never re-derive it from message mentions.
        loadInbox({ workspaceId, limit: 100 }),
      ])
      if (!mountedRef.current || sequence !== refreshSequenceRef.current) return false
      if (loaded.ok) { setView(current => current === undefined ? loaded.value : mergeProjectView(current, loaded.value)); hasLoadedProject.current = true } else setLoadError(loaded.error.message)
      // An expansion may have landed while this refresh was still reading the shorter page.
      const boardSuperseded = finishedLimit !== finishedLimitRef.current
      if (!boardSuperseded) {
        if (loadedTaskBoard.ok) setTaskBoard(loadedTaskBoard.value); else setLoadError(loadedTaskBoard.error.message)
      }
      if (loadedMembers.ok) setMembers(loadedMembers.value); else setLoadError(loadedMembers.error.message)
      if (!loadedInbox.ok) setLoadError(loadedInbox.error.message)
      setUnreadByThread(current => applyInboxRead(current, loadedInbox))
      const succeeded = loaded.ok && (boardSuperseded || loadedTaskBoard.ok) && loadedMembers.ok && loadedInbox.ok
      if (succeeded) setLoadError(undefined)
      return succeeded
    } catch (cause) {
      if (mountedRef.current && sequence === refreshSequenceRef.current) setLoadError(cause instanceof Error ? cause.message : String(cause))
      return false
    } finally {
      if (mountedRef.current && sequence === refreshSequenceRef.current) setLoading(false)
    }
  }

  const refreshMembers = async () => {
    if (!mountedRef.current) return
    try {
      const loaded = await loadMembers({ workspaceId })
      if (!mountedRef.current) return
      if (loaded.ok) setMembers(loaded.value); else setLoadError(loaded.error.message)
    } catch (cause) {
      if (mountedRef.current) setLoadError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const onMemberChange: Parameters<ProjectReads['subscribeChanges']>[1] = update => {
    if (!mountedRef.current) return
    if (update.type === 'failed') { setLoadError(update.message); return }
    void refreshMembers()
  }

  useEffect(() => {
    mountedRef.current = true
    hasLoadedProject.current = false
    finishedLimitRef.current = FINISHED_PAGE
    setFinishedLimit(FINISHED_PAGE)
    setView(undefined)
    setLoadError(undefined)
    setLoading(true)
    setSubscriptions(undefined)
    setSubscriptionsError(undefined)
    setSubscriptionsLoading(true)
    hasLoadedSubscriptions.current = false
    subscriptionSequenceRef.current = 0
    void refresh()
    if (subscriptionsActiveRef.current) void refreshSubscriptions()
    const disposers = [
      subscribeChanges({ kind: 'project', projectRef }, update => {
        if (!mountedRef.current) return
        if (update.type === 'failed') { setLoadError(update.message); return }
        void refresh()
        if (subscriptionsActiveRef.current) void refreshSubscriptions()
      }),
      subscribeChanges({ kind: 'workspace', workspaceId }, update => { onMemberChange(update) }),
      subscribeChanges({ kind: 'presence', workspaceId }, update => { onMemberChange(update) }),
    ]
    return () => {
      mountedRef.current = false
      refreshSequenceRef.current += 1
      for (const dispose of disposers) dispose()
    }
  }, [workspaceId, projectRef])

  return {
    view, members, unreadByThread, loadError, loading, refresh, handlePanelRead,
    taskBoard, expandingFinished, expandFinished,
    finishedHasMore: taskBoard?.finishedTruncated === true && finishedLimit < EXPANDED_FINISHED_LIMIT,
    subscriptions, subscriptionsLoading, subscriptionsError, refreshSubscriptions,
  }
}
