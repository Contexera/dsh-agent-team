import { useCallback, useEffect, useState } from 'react'
import type { AgentTeamMemberId, AgentTeamTaskBoardItem } from '@contexera/dsh-agent-team/types'
import type { TeamConversationProps } from './slots.ts'
import { TaskBoardCard, TaskBoardColumns, taskBoardColumns } from './TeamTaskBoardView.tsx'
import projectCss from './project.module.css'
import css from './conversation.module.css'

export function TeamTaskBoardPage({ useWorkspaces, loadTaskBoard, subscribeChanges, selectWorkspace, selectThread, t }: Pick<TeamConversationProps, 'useWorkspaces' | 'loadTaskBoard' | 'subscribeChanges' | 'selectWorkspace' | 'selectThread' | 't'>) {
  const workspaces = useWorkspaces(state => state.items)
  const [items, setItems] = useState<readonly AgentTeamTaskBoardItem[]>()
  // The reader the boards are relative to, so a card can say 「你负责」 the way the Project board does.
  const [humanMemberId, setHumanMemberId] = useState<AgentTeamMemberId>()
  const [error, setError] = useState<string>()
  const refresh = useCallback(async () => {
    const results = await Promise.all(workspaces.map(async workspace => loadTaskBoard({ workspaceId: workspace.workspaceId })))
    const failed = results.find(result => !result.ok)
    setError(failed?.ok === false ? failed.error.message : undefined)
    if (failed === undefined) {
      setItems(results.flatMap(result => result.ok ? result.value.open : []).sort((a, b) => b.lastActivitySequence - a.lastActivitySequence))
      const first = results.find(result => result.ok)
      setHumanMemberId(first !== undefined && first.ok ? first.value.humanMemberId : undefined)
    }
  }, [loadTaskBoard, workspaces])
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => subscribeChanges(undefined, update => { if (update.type === 'changed') void refresh() }), [refresh, subscribeChanges])
  return <main className={css.surface} data-team-task-board>
    <div className={`${css.surfaceHeader} ${css.surfaceHeaderStacked}`}><header className={css.headerRow}><div className={css.headerCopy}><h1>{t('taskBoard')}</h1><p>{t('taskBoardHint')}</p></div></header></div>
    <section className={projectCss.board}>
      {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      {items === undefined && error === undefined && <div className={css.emptySurface}><p className={css.loadingState}><span className={css.loadingMark} aria-hidden="true" />{t('boardLoading')}</p></div>}
      {items !== undefined && items.length === 0 && <div className={css.emptySurface}><p className={css.emptyState}>{t('taskBoardEmpty')}</p></div>}
      {items !== undefined && items.length > 0 && <TaskBoardColumns
        columns={taskBoardColumns(items)}
        renderCard={item => <TaskBoardCard
          key={item.task.taskRef}
          item={item}
          humanMemberId={humanMemberId}
          t={t}
          onOpen={() => { selectWorkspace(item.workspaceId); selectThread(item.threadRef, item.projectRef, item.task.taskRef, item.taskNumber) }}
        />}
        t={t}
      />}
    </section>
  </main>
}
