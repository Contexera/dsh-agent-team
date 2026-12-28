import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AgentTeamMemberId, AgentTeamTaskBoardItem } from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamConversationProps } from './slots.ts'
import { TaskBoardCard, TaskBoardColumns, taskBoardColumns } from './TeamTaskBoardView.tsx'
import projectCss from './project.module.css'
import css from './conversation.module.css'

export function TeamTaskBoardPage({ useWorkspaces, loadTaskBoard, subscribeChanges, selectWorkspace, selectThread, t }: Pick<TeamConversationProps, 'useWorkspaces' | 'loadTaskBoard' | 'subscribeChanges' | 'selectWorkspace' | 'selectThread' | 't'>) {
  const workspaces = useWorkspaces(state => state.items)
  const [items, setItems] = useState<readonly AgentTeamTaskBoardItem[]>()
  const [scope, setScope] = useState<'all' | 'pending' | 'mine'>('all')
  const [filterWorkspaceId, setFilterWorkspaceId] = useState<WorkspaceId>()
  // The reader the boards are relative to, so a card can say 「你负责」 the way the Project board does.
  const [humanMemberId, setHumanMemberId] = useState<AgentTeamMemberId>()
  const [error, setError] = useState<string>()
  const generation = useRef(0)
  const invalidate = useCallback((message: string) => {
    generation.current += 1
    setItems(undefined)
    setError(message)
  }, [])
  const refresh = useCallback(async () => {
    const seq = ++generation.current
    try {
      const boards = await Promise.all(workspaces.map(async ({ workspaceId }) => {
        const result = await loadTaskBoard({ workspaceId, finishedLimit: 1 })
        if (!result.ok) throw new Error(result.error.message)
        return result.value
      }))
      if (seq !== generation.current) return
      setItems(boards.flatMap(board => board.open).sort((a, b) => b.lastActivitySequence - a.lastActivitySequence))
      setHumanMemberId(boards[0]?.humanMemberId)
      setError(undefined)
    } catch (cause) {
      if (seq === generation.current) invalidate(cause instanceof Error ? cause.message : String(cause))
    }
  }, [invalidate, loadTaskBoard, workspaces])
  useEffect(() => {
    void refresh()
    const stop = subscribeChanges(undefined, update => {
      if (update.type === 'changed') void refresh()
      else invalidate(update.message)
    })
    return () => { generation.current += 1; stop() }
  }, [invalidate, refresh, subscribeChanges])

  const workspaceTitles = useMemo(() => new Map(workspaces.map(workspace => [workspace.workspaceId, workspace.title])), [workspaces])
  const effectiveFilter = filterWorkspaceId !== undefined && workspaceTitles.has(filterWorkspaceId) ? filterWorkspaceId : undefined
  const countsByWorkspace = useMemo(() => {
    const counts = new Map<WorkspaceId, number>()
    for (const item of items ?? []) counts.set(item.workspaceId, (counts.get(item.workspaceId) ?? 0) + 1)
    return counts
  }, [items])
  const workspaceItems = useMemo(() => {
    if (items === undefined) return undefined
    return effectiveFilter === undefined ? items : items.filter(item => item.workspaceId === effectiveFilter)
  }, [items, effectiveFilter])
  const pending = workspaceItems?.filter(item => item.nextAction !== undefined)
  const mine = workspaceItems?.filter(item => item.relation === 'accountable' || item.relation === 'executor')
  const visibleItems = scope === 'pending' ? pending : scope === 'mine' ? mine : workspaceItems
  const showWorkspaceOnCards = workspaces.length > 1 && effectiveFilter === undefined

  return <main className={css.surface} data-team-task-board>
    <div className={`${css.surfaceHeader} ${css.surfaceHeaderStacked}`}><header className={css.headerRow}><div className={css.headerCopy}><h1>{t('taskBoard')}</h1><p>{t('taskBoardHint')}</p></div></header></div>
    <section className={projectCss.board}>
      {error !== undefined && <div className={projectCss.boardFilters}>
        <p className={css.error} role="alert">{error}</p>
        <Button size="sm" variant="outline" onClick={() => { void refresh() }}>{t('retry')}</Button>
      </div>}
      {items === undefined && error === undefined && <div className={css.emptySurface}><p className={css.loadingState}><span className={css.loadingMark} aria-hidden="true" />{t('boardLoading')}</p></div>}
      {items !== undefined && items.length === 0 && <div className={css.emptySurface}><p className={css.emptyState}>{t('taskBoardEmpty')}</p></div>}
      {items !== undefined && items.length > 0 && workspaces.length > 1 && (
        <div className={projectCss.boardFilters} role="group" aria-label={t('workspaces')} data-team-board-filters>
          <Button
            size="sm"
            variant="outline"
            className={effectiveFilter === undefined ? css.toggleOn : undefined}
            aria-pressed={effectiveFilter === undefined}
            onClick={() => { setFilterWorkspaceId(undefined) }}
          >
            {t('taskBoardAllWorkspaces', { count: items.length })}
          </Button>
          {workspaces.map(workspace => {
            const active = effectiveFilter === workspace.workspaceId
            return (
              <Button
                key={workspace.workspaceId}
                size="sm"
                variant="outline"
                className={active ? css.toggleOn : undefined}
                aria-pressed={active}
                onClick={() => { setFilterWorkspaceId(active ? undefined : workspace.workspaceId) }}
              >
                {t('taskBoardWorkspaceFilter', { title: workspace.title, count: countsByWorkspace.get(workspace.workspaceId) ?? 0 })}
              </Button>
            )
          })}
        </div>
      )}
      {workspaceItems !== undefined && workspaceItems.length > 0 && (
        <div className={projectCss.boardFilters} role="group" aria-label={t('taskBoardScope')}>
          {([['all', 'taskBoardAll', workspaceItems.length], ['pending', 'taskBoardPending', pending?.length ?? 0],
            ['mine', 'taskBoardMine', mine?.length ?? 0]] as const).map(([value, label, count]) =>
            <Button key={value} size="sm" variant="outline" className={scope === value ? css.toggleOn : undefined}
              aria-pressed={scope === value} onClick={() => { setScope(value) }}>{t(label, { count })}</Button>)}
        </div>
      )}
      {items !== undefined && items.length > 0 && visibleItems !== undefined && visibleItems.length === 0 && (
        <div className={css.emptySurface}><p className={css.emptyState}>{t(workspaceItems?.length === 0 ? 'taskBoardWorkspaceEmpty' : 'taskBoardScopeEmpty')}</p></div>
      )}
      {visibleItems !== undefined && visibleItems.length > 0 && <TaskBoardColumns
        columns={taskBoardColumns(visibleItems)}
        renderCard={item => <TaskBoardCard
          key={item.task.taskRef}
          item={item}
          workspaceTitle={showWorkspaceOnCards ? (workspaceTitles.get(item.workspaceId) ?? item.workspaceId) : undefined}
          humanMemberId={humanMemberId}
          t={t}
          onOpen={() => { selectWorkspace(item.workspaceId); selectThread(item.threadRef, item.projectRef, item.task.taskRef, item.taskNumber) }}
        />}
        t={t}
      />}
    </section>
  </main>
}
