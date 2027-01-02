import { useSyncExternalStore } from 'react'
import type { TeamConversationProps } from './slots.ts'
import { useHumanIdentity } from './human-identity.ts'
import { TeamProjectPage } from './TeamProjectPage.tsx'
import { TeamInboxPage } from './TeamInboxPage.tsx'
import { TeamTaskBoardPage } from './TeamTaskBoardPage.tsx'
import { TeamThreadPage } from './TeamThreadPage.tsx'
import { TeamManagerGate } from './TeamManagerGate.tsx'
import { TeamWorkspaceOverview } from './TeamWorkspaceOverview.tsx'
import css from './conversation.module.css'

export function TeamConversation({ t, useWorkspaces, navigation, drafts, humanIdentity, putAttachment, getAttachment, openAttachment, loadAttachmentApplications, loadProjects, loadTaskBoard, readThread, loadThreadHistory, threadObservations, subscribeChanges, loadMembers, loadInbox, postMainMessage, startThread, readMainStream, mainStreamHistory, reply, changeAttention, transferTask, changeTask, promoteThread, selectThread, selectDiscussion, closeDiscussion, selectProject, selectWorkspace, selectManager, backToWorkspace, resolveTaskRefs, resolveThreadRefs, resolveMessageRefs, openMemberSession, loadManagerSession, openResolvedManagerSession, applyManagerDraftPrompt, consumeManagerDraftPrompt, showManagerWorkspaceEmpty, resolveManagerSession, loadSubscriptions, loadSubscriptionLogs, pauseSubscription, resumeSubscription, deleteSubscription, addMember, createProject, addProjectOwner, loadModels }: TeamConversationProps) {
  const navigationState = useSyncExternalStore(navigation.subscribe, navigation.getSnapshot, navigation.getSnapshot)
  const identity = useHumanIdentity(humanIdentity)
  const humanName = identity.name ?? t('human')
  const workspaces = useWorkspaces(state => state.items)
  const current = workspaces.find(workspace => workspace.workspaceId === navigationState.workspaceId)
  const managerWorkspaceId = workspaces.length > 0 ? (current?.workspaceId ?? workspaces[0]?.workspaceId) : navigationState.workspaceId
  if (navigationState.manager === true) {
    return <TeamManagerGate navigation={navigation} {...(managerWorkspaceId === undefined ? {} : { workspaceId: managerWorkspaceId })} loadManagerSession={loadManagerSession} openResolvedManagerSession={openResolvedManagerSession} applyManagerDraftPrompt={applyManagerDraftPrompt} consumeManagerDraftPrompt={consumeManagerDraftPrompt} resolveManagerSession={resolveManagerSession} showManagerWorkspaceEmpty={showManagerWorkspaceEmpty} t={t} />
  }
  if (navigationState.inbox === true) {
    // The Inbox page is global; selecting it clears the Project/Thread faces, so this face owns the seat while the flag stands.
    return <TeamInboxPage key="inbox" useWorkspaces={useWorkspaces} loadInbox={loadInbox} subscribeChanges={subscribeChanges} selectWorkspace={selectWorkspace} selectThread={selectThread} selectDiscussion={selectDiscussion} selectProject={selectProject} humanName={humanName} {...(identity.avatarUrl === undefined ? {} : { humanAvatarUrl: identity.avatarUrl })} t={t} />
  }
  if (navigationState.board === true) return <TeamTaskBoardPage useWorkspaces={useWorkspaces} loadTaskBoard={loadTaskBoard} subscribeChanges={subscribeChanges} selectWorkspace={selectWorkspace} selectThread={selectThread} t={t} />
  if (current !== undefined && navigationState.threadRef !== undefined) {
    return <TeamThreadPage key={navigationState.threadRef} mainStreamHistory={mainStreamHistory} humanName={humanName} resolveMessageRefs={resolveMessageRefs} {...(identity.avatarUrl === undefined ? {} : { humanAvatarUrl: identity.avatarUrl })} workspaceId={current.workspaceId} putAttachment={putAttachment} {...(openAttachment === undefined ? {} : { openAttachment })} {...(loadAttachmentApplications === undefined ? {} : { loadAttachmentApplications })} threadRef={navigationState.threadRef} backToWorkspace={backToWorkspace} selectProject={selectProject} selectThread={selectThread} selectDiscussion={selectDiscussion} resolveTaskRefs={resolveTaskRefs} resolveThreadRefs={resolveThreadRefs} openMemberSession={openMemberSession} {...(navigationState.projectRef === undefined ? {} : { projectRef: navigationState.projectRef })} {...(navigationState.taskRef === undefined ? {} : { taskRef: navigationState.taskRef })} {...(navigationState.taskNumber === undefined ? {} : { taskNumber: navigationState.taskNumber })} drafts={drafts} getAttachment={getAttachment} readThread={readThread} loadProjects={loadProjects} loadThreadHistory={loadThreadHistory} threadObservations={threadObservations} subscribeChanges={subscribeChanges} loadMembers={loadMembers} reply={reply} changeAttention={changeAttention} transferTask={transferTask} changeTask={changeTask} promoteThread={promoteThread} t={t} />
  }
  if (current !== undefined && navigationState.projectRef !== undefined) {
    // A discussion swap must not remount the Project page: its panel replaces the open one in place and re-reads the
    // discussion it was handed, so the feed behind it keeps its scroll.
    return <TeamProjectPage key={navigationState.projectRef} humanName={humanName} resolveMessageRefs={resolveMessageRefs} {...(identity.avatarUrl === undefined ? {} : { humanAvatarUrl: identity.avatarUrl })} workspaceId={current.workspaceId} projectRef={navigationState.projectRef} drafts={drafts} putAttachment={putAttachment} getAttachment={getAttachment} {...(openAttachment === undefined ? {} : { openAttachment })} {...(loadAttachmentApplications === undefined ? {} : { loadAttachmentApplications })} loadProjects={loadProjects} loadTaskBoard={loadTaskBoard} subscribeChanges={subscribeChanges} loadMembers={loadMembers} loadInbox={loadInbox} postMainMessage={postMainMessage} startThread={startThread} readMainStream={readMainStream} mainStreamHistory={mainStreamHistory} readThread={readThread} loadThreadHistory={loadThreadHistory} threadObservations={threadObservations} reply={reply} changeAttention={changeAttention} promoteThread={promoteThread} selectThread={selectThread} selectDiscussion={selectDiscussion} closeDiscussion={closeDiscussion} selectProject={selectProject} {...(navigationState.discussionRef === undefined ? {} : { discussionRef: navigationState.discussionRef })} {...(navigationState.discussionAnchor === undefined ? {} : { discussionAnchor: navigationState.discussionAnchor })} resolveTaskRefs={resolveTaskRefs} resolveThreadRefs={resolveThreadRefs} openMemberSession={openMemberSession} loadSubscriptions={loadSubscriptions} loadSubscriptionLogs={loadSubscriptionLogs} pauseSubscription={pauseSubscription} resumeSubscription={resumeSubscription} deleteSubscription={deleteSubscription} t={t} />
  }
  if (current !== undefined) {
    return (
      <TeamWorkspaceOverview
        key={current.workspaceId}
        workspaceId={current.workspaceId}
        workspaceTitle={current.title}
        loadProjects={loadProjects}
        loadMembers={loadMembers}
        loadTaskBoard={loadTaskBoard}
        loadModels={loadModels}
        addMember={addMember}
        createProject={createProject}
        addProjectOwner={addProjectOwner}
        subscribeChanges={subscribeChanges}
        selectProject={selectProject}
        selectThread={selectThread}
        selectManager={selectManager}
        openMemberSession={openMemberSession}
        t={t}
      />
    )
  }
  return <main className={css.welcomeSurface} data-team-conversation>
    <div className={css.welcome}>
      <span className={css.welcomeEyebrow}>{t('teamMode')}</span>
      <h1>{t('team')}</h1>
      <p>{t('empty')}</p>
    </div>
  </main>
}
