import { describe, expect, it } from 'vitest'
import { TYPERT } from '../lib/typert.host.js'
import remote from '../lib/typert.remote-client.js'

interface GeneratedInvocation {
  readonly method: string
}

interface GeneratedHost {
  readonly invocations: readonly GeneratedInvocation[]
}

interface GeneratedRemote {
  readonly descriptors: readonly GeneratedInvocation[]
}

const EXPECTED_REMOTE_METHODS = [
  'addMember',
  'addProjectOwner',
  'archiveMember',
  'archiveProject',
  'attachmentApplications',
  'baselineSubscription',
  'cancelMemberReminder',
  'changeAttention',
  'changeTask',
  'changes',
  'createProject',
  'createSubscription',
  'deleteSubscription',
  'environment',
  'extraToolGrants',
  'getAttachment',
  'getHumanAvatar',
  'getMemberAvatar',
  'humanProfile',
  'inbox',
  'inspectWorker',
  'joinWorkspace',
  'leaveWorkspace',
  'listMemberAvatars',
  'mainStreamHistory',
  'managerSession',
  'memberImpact',
  'memberReminders',
  'members',
  'mutateExtraToolGrants',
  'newManagerSession',
  'openAttachment',
  'pauseSubscription',
  'postMainMessage',
  'probeMcpServer',
  'promoteThread',
  'putAttachment',
  'putHumanAvatar',
  'putMemberAvatar',
  'readMainStream',
  'readMessage',
  'readThread',
  'recoverMember',
  'recycleMember',
  'removeHumanAvatar',
  'removeMemberAvatar',
  'removeProjectOwner',
  'replaySubscriptionDelivery',
  'reply',
  'resetSubscriptionWebhook',
  'resolveMessageRefs',
  'resolveTaskRefs',
  'resolveThreadRefs',
  'resumeSubscription',
  'sessionOwnership',
  'setHumanProfile',
  'setSidebarOrder',
  'sidebarOrder',
  'startThread',
  'stopWorker',
  'subscriptionDeliveries',
  'subscriptionLogs',
  'subscriptions',
  'taskBoard',
  'testSubscription',
  'testSubscriptionDraft',
  'threadHistory',
  'threadObservations',
  'toolCatalog',
  'transferTask',
  'updateMember',
  'updateProject',
  'updateProjectOwner',
  'updateSubscription',
  'view',
  'workerRuns',
]

describe('Agent Team generated Typert boundary', () => {
  it('publishes exactly the intended Agent Team Client boundary', () => {
    const host = TYPERT as GeneratedHost
    const client = remote as unknown as GeneratedRemote
    const hostMethods = host.invocations.map(invocation => invocation.method)
    const clientMethods = client.descriptors.map(invocation => invocation.method)
    expect([...hostMethods].sort()).toEqual(EXPECTED_REMOTE_METHODS)
    expect([...clientMethods].sort()).toEqual(EXPECTED_REMOTE_METHODS)
  })
})
