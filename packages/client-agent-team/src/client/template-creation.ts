import type {
  AgentTeamClientMemberStatus, AgentTeamMemberId, AgentTeamModelSelection, AgentTeamProjectRef, AgentTeamRequestId,
} from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { isUncertainRemoteFailure, mintRequestId } from './requests.ts'
import type { TeamConversationProps } from './slots.ts'
import type { CollaborationTemplate } from './team-templates.ts'

export type TemplateHost = Pick<TeamConversationProps, 'loadMembers' | 'addMember' | 'createProject' | 'addProjectOwner' | 't'>

export interface TemplateMember {
  key: string
  source: '' | 'new' | AgentTeamMemberId
  handle: string
  description: string
  separateModel: boolean
  model: AgentTeamModelSelection | undefined
}

export function templateDraft(template: CollaborationTemplate, offerReuse: boolean) {
  const members: TemplateMember[] = template.members.map(member => ({
    key: member.key, handle: member.handle, source: offerReuse ? '' : 'new', description: '',
    separateModel: member.separateModel ?? false, model: undefined,
  }))
  const projects = template.projects.map(project => ({
    key: project.name, name: project.name, description: project.description,
    owners: members.map(({ key }) => ({
      key, selected: key === project.lead, responsibility: key === project.lead ? project.responsibility : '',
    })),
  }))
  return { members, projects }
}

export type TemplateDraft = ReturnType<typeof templateDraft>

export function templateProgress() {
  return {
    members: new Map<string, AgentTeamMemberId>(),
    projects: new Map<string, AgentTeamProjectRef>(),
    grants: new Set<string>(),
    requests: new Map<string, AgentTeamRequestId>(),
  }
}

type Progress = ReturnType<typeof templateProgress>

export function availableTeammates(roster: readonly AgentTeamClientMemberStatus[], workspaceId: WorkspaceId) {
  return roster.filter(entry => entry.workspaceIds.includes(workspaceId)
    && entry.member.state === 'enabled' && entry.availability === 'active')
}

export function cleanHandle(handle: string) {
  return handle.trim().replace(/^@/, '').trim()
}

function memberInput(member: TemplateMember, sharedModel: AgentTeamModelSelection | undefined) {
  return { handle: cleanHandle(member.handle), description: member.description.trim(),
    model: member.separateModel ? member.model : sharedModel }
}

// A reply can be lost after the Host has committed the write. Only replay the same payload for the same slot.
function memberRequestKey(member: TemplateMember, sharedModel: AgentTeamModelSelection | undefined) {
  return JSON.stringify(['member', member.key, memberInput(member, sharedModel)])
}

export function templateConflict(
  draft: TemplateDraft, sharedModel: AgentTeamModelSelection | undefined, roster: readonly AgentTeamClientMemberStatus[],
  workspaceId: WorkspaceId, progress: Progress, t: TemplateHost['t'], strict = true,
): string | undefined {
  const available = availableTeammates(roster, workspaceId)
  const normalized = (handle: string) => cleanHandle(handle).normalize('NFKC').toLowerCase()
  const taken = new Set(roster.filter(({ member }) => member.state === 'enabled' || member.state === 'suspended')
    .map(({ member }) => normalized(member.handle)))
  const seen = new Set<string>()
  for (const member of draft.members) {
    if (member.source === '') continue
    const created = progress.members.get(member.key)
    const id = created ?? (member.source === 'new' ? undefined : member.source)
    const current = available.find(entry => entry.member.memberId === id)
    if (id && !current) {
      // During render, the parent roster may not have refreshed after a partial create yet;
      // only reject if the roster already observes the created member as unavailable, or during authoritative commit.
      if (created && !strict && !roster.some(entry => entry.member.memberId === created)) {
        // Still validate handle uniqueness below.
      } else {
        return created ? t('templateDialogUnavailable', { name: cleanHandle(member.handle) }) : t('templateDialogMemberGone')
      }
    }
    const name = cleanHandle(current?.member.handle ?? member.handle)
    if (!name) continue
    const key = normalized(name)
    if (seen.has(key)) return t('templateDialogDuplicateHandle', { name })
    if (!id && taken.has(key) && !progress.requests.has(memberRequestKey(member, sharedModel))) {
      return t('templateDialogHandleConflict', { name })
    }
    seen.add(key)
  }
}

export async function createFromTemplate(
  host: TemplateHost, workspaceId: WorkspaceId, draft: TemplateDraft,
  sharedModel: AgentTeamModelSelection | undefined, progress: Progress,
): Promise<AgentTeamProjectRef> {
  async function write<T>(key: string, send: (requestId: AgentTeamRequestId) => Promise<RemoteResult<T>>): Promise<T> {
    const id = progress.requests.get(key) ?? mintRequestId()
    progress.requests.set(key, id)
    const result = await send(id)
    if (!result.ok) {
      if (!isUncertainRemoteFailure(result.error)) progress.requests.delete(key)
      throw new Error(result.error.message)
    }
    progress.requests.delete(key)
    return result.value
  }

  // Resolve the selected IDs again before writing. An identical handle never substitutes for a departed Member.
  const roster = await host.loadMembers({ workspaceId })
  if (!roster.ok) throw new Error(roster.error.message)
  const conflict = templateConflict(draft, sharedModel, roster.value, workspaceId, progress, host.t)
  if (conflict) throw new Error(conflict)
  const ids = new Map(progress.members)
  for (const member of draft.members) {
    if (member.source === '') throw new Error(host.t('templateDialogMemberGone'))
    if (member.source !== 'new') {
      ids.set(member.key, member.source)
      continue
    }
    if (ids.has(member.key)) continue
    const { handle, description, model } = memberInput(member, sharedModel)
    if (!model) throw new Error(host.t('templateDialogModelRequired'))
    const { status } = await write(memberRequestKey(member, sharedModel), requestId => host.addMember({
      requestId, workspaceId, handle, description,
      presetId: 'team-member', projectRefs: [], model,
    }))
    progress.members.set(member.key, status.member.memberId)
    ids.set(member.key, status.member.memberId)
    if (status.availability !== 'active') throw new Error(host.t('templateDialogUnavailable', { name: handle }))
  }

  for (const project of draft.projects) {
    let projectRef = progress.projects.get(project.key)
    if (!projectRef) {
      const name = project.name.trim()
      const description = project.description.trim()
      const result = await write(JSON.stringify(['project', project.key, name, description]), requestId =>
        host.createProject({ requestId, workspaceId, name, description }))
      projectRef = result.project.projectRef
      progress.projects.set(project.key, projectRef)
    }
    for (const grant of project.owners) {
      const key = `${project.key}:${grant.key}`
      if (!grant.selected || progress.grants.has(key)) continue
      const memberId = ids.get(grant.key)!
      const responsibility = grant.responsibility.trim()
      await write(JSON.stringify(['owner', projectRef, memberId, responsibility]), requestId =>
        host.addProjectOwner({ requestId, workspaceId, projectRef, memberId, responsibility }))
      progress.grants.add(key)
    }
  }
  return progress.projects.get(draft.projects[0]!.key)!
}
