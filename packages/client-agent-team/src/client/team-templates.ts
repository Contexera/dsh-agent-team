export type CollaborationTemplateId =
  | 'solo-owner-workers'
  | 'dual-peer'
  | 'parallel-streams'
  | 'event-watch'
  | 'heterogeneous-challenge'

export interface CollaborationTemplate {
  readonly id: CollaborationTemplateId
  readonly title: string
  readonly tagline: string
  readonly whyItWorks: string
  readonly members: readonly {
    readonly key: string
    readonly handle: string
    readonly separateModel?: boolean
  }[]
  readonly projects: readonly {
    readonly name: string
    readonly description: string
    readonly lead: string
    readonly responsibility: string
  }[]
}

// Locale changes the examples' wording only. Identity choices and owner grants are editable drafts.
function templates(english: boolean): readonly CollaborationTemplate[] {
  const text = (zh: string, en: string) => english ? en : zh
  const peers = [{ key: 'peer-a', handle: 'nova' }, { key: 'peer-b', handle: 'atlas' }]

  return [
    {
      id: 'solo-owner-workers',
      title: text('一个队友，你来验收', 'One teammate, you review'),
      tagline: text('把一件事交给同一位队友持续跟进，结果由你把关。',
        'Keep one teammate responsible for a result and review their work yourself.'),
      whyItWorks: text('告诉队友什么算做完。让他认领任务、交付检查结果，再由你验收。需要临时帮手时，可以在团队设置中开启 Worker 委派。',
        'Agree on what done means. Ask your teammate to claim the work and bring you the evidence for review. Worker delegation is optional in Team settings.'),
      members: [{ key: 'pilot', handle: 'pilot' }],
      projects: [{
        name: 'mainline',
        description: text('跟进当前目标，记录每次交付的结果和验证方法。', 'Track the current goal, deliveries, and how to verify them.'),
        lead: 'pilot',
        responsibility: text('推进目标，交付前自查，把结果和遗留问题交给我验收。', 'Drive the work, check the result, and bring it to me for acceptance with any open issues.'),
      }],
    },
    {
      id: 'dual-peer',
      title: text('两人互相验收', 'Take turns reviewing'),
      tagline: text('一人推进并验收，一人动手。下个任务可以互换。',
        'One teammate drives and reviews a task while the other does it. They can swap on the next one.'),
      whyItWorks: text('建任务时让验收的人负责推进，另一人认领执行。若负责人也认领过，验收待办会交给你。只发 @ 消息不会改派。',
        'Make the reviewer accountable for the task and have the other teammate claim it. If the reviewer also claims it, review falls to you. A mention leaves the assignment unchanged.'),
      members: peers,
      projects: [{
        name: 'core',
        description: text('每项交付都由另一人复核关键结果。', 'Have a second person verify each delivery.'),
        lead: 'peer-a',
        responsibility: text('安排每项任务的执行与独立验收。自己执行时，让同伴负责推进和验收。', 'Arrange an independent check for each task. When you do the work, make your peer accountable for driving and verifying it.'),
      }],
    },
    {
      id: 'parallel-streams',
      title: text('同时做几个项目', 'Run projects in parallel'),
      tagline: text('两个目标分开推进，有交集时再一起商量。', 'Move two goals forward separately and coordinate where they overlap.'),
      whyItWorks: text('例如，一个项目让数据能完整导出，另一个让多端同步更可靠。各有负责人，第三位队友可以跨项目验证同一处改动。',
        'For example, one owner drives complete exports and another reliable sync. A third teammate can check how a change affects both.'),
      members: [...peers, { key: 'peer-c', handle: 'iris' }],
      projects: [
        {
          name: 'export',
          description: text('导出的数据可以完整恢复。', 'Make exported data fully restorable.'),
          lead: 'peer-a',
          responsibility: text('验证导出和恢复，格式变化时和同步项目协调。', 'Check exports and restores. Coordinate format changes with the sync project.'),
        },
        {
          name: 'sync',
          description: text('多台设备能同步最新数据且不会丢失修改。', 'Keep devices in sync without losing edits.'),
          lead: 'peer-b',
          responsibility: text('跟进同步冲突与数据一致性，验证离线后恢复的结果。', 'Resolve sync conflicts and check consistency after reconnecting.'),
        },
      ],
    },
    {
      id: 'event-watch',
      title: text('跟进外部变化', 'Follow external changes'),
      tagline: text('有新反馈或构建失败时，判断是否需要处理。', 'Decide what needs action when feedback arrives or a build fails.'),
      whyItWorks: text('建好项目后，告诉负责人要留意什么、多久检查一次、何时找你。请他建立并验证订阅。模板本身不会启动订阅。',
        'Tell the owner what to watch, how often, and when to involve you. Ask them to set up and verify the subscription. This template starts no subscriptions.'),
      members: [{ key: 'watch-a', handle: 'sentinel' }, { key: 'watch-b', handle: 'anchor' }],
      projects: [{
        name: 'watch',
        description: text('发现值得处理的变化，跟进到问题解决。', 'Identify actionable changes and follow them through to resolution.'),
        lead: 'watch-a',
        responsibility: text('约定触发条件，验证通知能送达，协调处理并确认恢复。', 'Agree on triggers, verify delivery, and coordinate the response through recovery.'),
      }],
    },
    {
      id: 'heterogeneous-challenge',
      title: text('让两个模型各想一遍', 'Compare two models'),
      tagline: text('先各自给出理由，再用证据解决分歧。', 'Gather two proposals and test where their reasoning differs.'),
      whyItWorks: text('选择使用不同模型的队友，请他们各自提出方案和依据，再一起找反例。复用队友会保留原来的模型。',
        'Choose teammates with different models. Ask for their reasoning separately, then test counterexamples together. Existing teammates keep their models.'),
      members: [{ key: 'explorer-a', handle: 'prism' }, { key: 'explorer-b', handle: 'vector', separateModel: true }],
      projects: [{
        name: 'exploration',
        description: text('比较方案，记录关键证据和最后的取舍。', 'Compare proposals and record the evidence behind the decision.'),
        lead: 'explorer-a',
        responsibility: text('约定比较标准，用实验核对分歧，记录仍不确定的地方。', 'Agree on criteria, test conflicting claims, and record what remains uncertain.'),
      }],
    },
  ]
}

const zh = templates(false)
const en = templates(true)

export function collaborationTemplatesForLocale(localeCode: string): readonly CollaborationTemplate[] {
  return localeCode === 'en' ? en : zh
}
