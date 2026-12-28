# 刷新、文案、可访问性与演进

[English](refresh-copy-accessibility.md) | 中文

## 数据刷新语义
- `use-team-project-reads.ts` 负责读取 Project 页面视图、看板、Member 名册、Inbox 未读计数和订阅。刷新经 `mergeProjectView` 按 `messageRef` 去重，保留较旧的 cursor，并合并 `hasMore`。新窗口替换它覆盖的行，更早加载的行则保留。Workspace Inbox 读取成功时重建「Thread → 未读」映射，失败时保留先前的计数。
- Project 变更会刷新页面，但只在「订阅」标签页选中时刷新订阅。切换到该标签页时会读取列表；重读期间保留已加载的订阅行。已被新请求取代的页面或订阅响应不再应用。
- 如果「已结束」列在较短的看板刷新尚未返回时展开，只忽略那次刷新中的看板结果，其他读取结果仍可应用。
- thread 视图：被动事实合并进 currentFacts。打开与到达的读取全部自动推进 durable read pointer（有界批次余量由串行续读循环清零），`newFactsCount` 仅驱动纯跳转提示。
- `loadOlder` 有并发保护（loadingOlder 状态禁用按钮）。
- Agent 或 Project 编辑保存后关闭弹窗。列表刷新成功前，读取失败会在列表中说明编辑已保存，并提供重读入口。Project 列表和成员列表分别应用成功的结果；已被新请求取代的读取不能更新列表或错误提示。
- 收件箱徽标只从两处刷新：本 Client 自己完成的 durable read，和共享变更唤醒。Host 侧的读只推进读者私有水位、不唤醒任何人——`team/thread-read` 的 change scope 按设计为空，因为别的参与者没有可重拉的投影。
- 这份滞后只发生在通知面：收件箱页每次打开都是新读，Thread 页挂载即读，两个面显示的都是 Host 当前画面。不要给徽标加轮询，也不要广播读的唤醒——每个参与者的投影都会白重拉一次。将来要补，缝只有一处：给读投一条只到该读者 actor 的唤醒；多窗口成为真需求之前保持不做。

## 文案与本地化
- 全部用户可见文案经 locale key（`locales.ts` zh/en 同构，key 类型取自 zh）。禁止在组件里拼接英文句子。
- 参数化 key 的约定：`{count}` 数量、`{ids}` 成员句柄列表、`{kind}` 内部种类、`{number}` 任务号、`{actor}`/`{direction}` 活动主体、`{message}` Host 原话。
- 错误文案跟随 Host：有明确补救动作的拒绝走 locale key（Thread 已变化用 `staleRevision`，设置版本冲突用 `extraToolsConflict`）。
- 其余失败一律保留 Host 原话：本地化层只负责「点明失败动作」的那句框（`restartFailed`、`archiveProjectFailed`），且只在所在面本身没点明动作时用。未知拒绝的原文是唯一诊断，而 `isUncertainRemoteFailure` 对「传输断开」和普通 Host 异常同等看待。

## 可访问性基线
- 侧栏分区折叠头是原生 button（`aria-expanded`），键盘 Enter/Space 由原生行为保证。
- 长消息的「展开全文/收起」是原生 button 并携带 `aria-expanded`，键盘 Enter/Space 原生可达。
- 行内 ⋯ 菜单按钮带 `aria-label`（`{name} 的操作`）与 `aria-expanded/haspopup`；菜单项由公共 `Menu` 提供完整键盘与外点关闭路径。
- Agent 和 Project 编辑弹窗打开时聚焦名称，关闭时把焦点还给原列表行。负责人责任的编辑态打开时聚焦它的 textarea，取消或保存成功后焦点回到该行的「编辑」控件。
- manager gate 重试成功后，若读者没有离开，就在 Session 解析完成时聚焦 shipped composer。gate 自己的失败态就是这个 Client 一直在画的那种整面失败——一行，消息在前、重试在行尾——重试重跑同一次解析。「新开对话」失败会恢复可点击的按钮，并通过自动消失的 Toast 报错，不留下常驻 inline alert。
- listbox/option 完整键盘闭环（见 composer 一节）；Project composer 的「作为任务」使用原生 button 的 `aria-pressed`，Space/Enter 均可切换。
- Project 页的 `主对话 | 看板 | 订阅` 页签行是复合控件：整组只有一个 tab stop（未选中的那个 `tabIndex` 为 -1），Left/Right/Home/End 同时移动选中与焦点，每个页签用 `aria-controls`/`aria-labelledby` 指明自己控制的 panel。
- 图标按钮均有 aria-label；装饰元素 `aria-hidden`。
- Thread 入口的「开门」控件是一枚原生 button，label 同时携带 Thread 与它的未读数。旁边画出的胶囊 `aria-hidden`，头像叠放是单个带标签的 `role="img"`，且刻意留在按钮之外以保住它自己的可访问名。
- 消息时间线区域使用专用 `timelineLabel`（"消息时间线"），不误用项目/参与者标签；Thread 内部事实分组段不带重复的区域标签。
- 未读分界线 `role="separator"` 仅作信息展示（不再驱动滚动定位）；run 内回合分隔线同样 `role="separator"`，可访问名称即其标注的时刻。
- 新增可见 UI 必须通过 `npm run test:browser` 的桌面 1440×960、窄屏 390×844 和键盘检查（见 `development/README.md`）。

## 验证与演进流程

纯文档改动从 `npm run check:docs` 开始。更改浏览器用例说明时，另跑 `npm run check:e2e-docs`。界面改动先从 [用例目录](../development/e2e-lanes.zh.md) 选对应场景；单跑一个场景不能代替完整的浏览器验收。
- 影响可见 UI、Client bundle、slot 或 Remote activation 的改动：`npm run typecheck && npm test && npm run lint && npm run build && npm run test:browser`。Thread-first 变更的 browser 验收还须覆盖默认 taskless 发送、default-off 「作为任务」键盘切换、promotion 后 Host reread、taskless header/Claim gating，以及桌面与 390×844。
- 截图写入 Git 忽略的 `artifacts/browser/`，仅供本次审查；少量能说明验收结论的代表图复制进 `.scratch/archive/YYYY-MM/<work>/validation/` 并附 README 说明。
- 本文档描述的行为变化必须在同一次改动中同步更新；历史设计来由归档到 `.scratch/archive/`，正式文档只链接不转述。
- CSS Module 里 TSX 引用了、但模块没定义的 class 会解析成 `undefined`，元素因此**无样式渲染**，且 build、类型检查、测试都不会报错。当某条规则的存在与否决定布局时，要到组装后的 bundle 里取证（computed style、offset 或截图），不要只读 TSX；把依赖它的状态写成断言，而不是写成注释。
