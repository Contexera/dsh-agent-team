# 侧栏工作区浏览器

[English](sidebar-browser.md) | 中文

## Workspace 选择器与侧栏列表

Projects、Agents 与 Team manager 均归属当前选中的 Workspace。收件箱和任务看板是跨工作区的全局入口，放在选择器上方并由一条细分隔线隔开。没有可选 Workspace 或原选择已失效时，选择器的位置显示提示，而不是不可用的空字段。

触发器沿用创建表单里单选字段的带框形态（`.workspaceTrigger`，12px 圆角、34px 行高、`aria-haspopup="menu"` 加 `aria-expanded`）。这行「你在哪」因此不被读成项目列表的第一项。触发器常驻 business 色文件夹图标，因为它始终在展示一个选择。触发器以自身文本写出所选 Workspace，完整路径挂 `title`。点击打开公共 `Menu` 并勾选当前项。

可访问名同时说出这是什么字段、它正显示哪个 Workspace。示例是 `工作区，Alpha`。看不见这个字段的读者，否则拿不到这个值。

这个菜单已是切换 Workspace 的唯一路径，打开即取焦。portal 出去的列表要下一帧才落位，列表挂载后，若菜单尚未取得焦点，选择器将焦点放到第一个可用选项。`autoFocus` 仍留给原语去管它自己的那份职责：以「当前聚焦行」为基准的方向键移动，以及 Esc 把焦点交回触发钮。

Workspace 概览是当前页时，概览携带 `aria-current='page'`。与原先被选中的那一行一致，取共享 hover 底色作为标记。字段自己的那层底色就是常态。底色才是「当前页」的记号。

Team manager 归属当前 Workspace，不再是全 home 共用的单一会话。展开侧栏与窄抽屉把它的卡片放在 Workspace 选择器正下方、项目与 Agents 之上；桌面收起 rail 在任务看板与 16px sliders 图标之间加细分隔线。rail 自上而下是「对话 → 收件箱 → 任务看板 → 分隔线 → 团队管理 → 项目 → Agents」。

三个快捷键仍保持原序——`⌥⌘1` 收件箱、`⌥⌘2` 任务看板、`⌥⌘3` 当前工作区的团队管理——注册进壳自己的快捷键服务，每条都是速查表里可改键的命令，而非私有 keydown。

骨架：「项目」「Agents」两个常驻分区共用原生 button 折叠头。折叠头是原生 button（`TeamSidebarSection`，`aria-expanded`，默认展开）。两个分区同处一个滚动容器，分区头右侧只放新增按钮。折叠状态是本浏览器偏好，不是 Team fact。两个面板均按工作区分键，经 `sidebar-sections.ts` 写 localStorage。key 是 `dsh.agent-team.sidebar-sections`。刷新与重挂载后保持，不进 ledger。工作区选择器是字段而非分区，自身不存折叠偏好。

刻意保持安静。折叠头无 hover 底色，仅 chevron 变色反馈。不展示分区计数。行形态有两样。项目行保留 `#` 标识。Agent 行复用头像语言并叠加 presence 角标。行内元数据（成员计数、presence 文字）已移除，保持列表简洁。

拖动立即更新浏览器里的行序。Host 按 Workspace 和列表（Projects 或 Agents）存顺序。首次读取只迁移还没被新拖动替换的旧顺序。新行追加，被移除的行退出。

定位高亮单一化，对齐宿主会话树「父静叶亮」的惯例。任一时刻侧栏只有一行携带 `aria-current='page'` 与 hover 底色。打开 Project/Thread 时是项目行。Member Session 视图打开时，是被选 Agent 卡片（`.agentSelect[aria-current='page']`）。否则：全局面（Inbox、任务看板、Team manager）在屏时是它自己的入口行，工作区概览在屏时才是选择器。全局面绝不把高亮留给其下的工作区选择器——它下面没有站着的概览。manager gate 还在解析、以及 shipped Conversation 已接管主区之后，manager 行都保留这个标记。

嵌入的 Member Session 与 manager 目的地都能压在「读者仍身处的 Team 面」之上。那可能是 Inbox 页、任务看板页，也可能是 Project/Thread。Member 视图的高亮归自己的 Agent 卡片；manager 的高亮归自己的入口行。下层那个面保留原位，但不携带高亮。覆盖层关闭后原样取回。Inbox 与任务看板入口同样如此：入口页面在屏上时才是被标记的那一行。

行级 ⋯ 菜单是 `TeamRowMenu`，复用公共 `Menu`。`Menu` 用 `portal` + `closeOnPointerLeave`，锚为裸 ellipsis 图标按钮。触屏常显操作按钮。使用鼠标时，悬停、键盘聚焦、菜单开启时可见。即使 Session 按钮被禁用，也能用 Tab 到达操作按钮。菜单开启时保持行高亮。菜单含「编辑」入口，打开对应编辑器。
- error 状态的 Member 可通过「恢复」调用 `recoverMember`。Host 向其活跃 Session 发送续作提示。该操作不写入账本。

Agent 与 Project 的创建、编辑共用 `TeamEditorDialog`。公共 `Modal` 保留标题、已保存的身份、关闭按钮和表单操作，中间内容独立滚动。说明支持多行输入。编辑中侧栏收起时保留面板，直至弹窗关闭。若侧栏图标可见，焦点回到对应按钮。

「编辑项目」提供名称和说明输入框。内容未变时禁用保存。提交调用 `updateProject`，相同内容重试复用请求。行文案在 Host 投影刷新后更新。Project 的参与关系由 Thread 参与派生。

项目编辑器的负责人区块（`负责人`，`TeamProjectOwners`）始终渲染：首行是固定的 Human（无移除钮），其后是 Agent 负责人（移除钮名为「移除负责人 @handle」），再列出该 Workspace 内尚非负责人的 enabled/suspended Agent（添加钮）。写入走 `addProjectOwner`/`removeProjectOwner`，非乐观，提交后随投影刷新出现；Host 报错显示在区块内的 alert。

每个 Agent 负责人的责任说明与名称左对齐，使用次要色和 12px/18px 字号与行高。未记录时显示三级灰「未说明」。超过 120 个字符时，默认只显示三行预览，末尾渐隐。下一行左侧可展开或收起，右侧是「编辑责任」。

编辑时，多行输入框显示已记录的内容，沿用 Input 的字号、底色、边框和焦点样式。独立按钮为「取消」和「保存责任」。留空提交会清空原文。Host 拒绝写入时，草稿与错误信息保留在原处。

候选 Agent 列表上方的多行输入框用于填写下一位负责人的责任，可留空，添加成功后清空。无候选时只显示一行提示。责任说明在 Host 投影刷新后更新。

侧栏「项目」标签旁、以及这个区块的「负责人」标签旁，各有一枚问号，悬停时把说明显示在问号右侧。盖住旁边那一行是可以的。项目是一块长期协作范围，点名项目外的人会把他加入。谁会收到一条消息，取决于关注和点名。两枚问号都是自己的按钮，看说明不会折叠分区，也不会提交编辑器。

「编辑 Agent」提供名称、说明和模型选择。模型目录来自 `session.modelCatalog`，不依赖活跃 Session。创建时必须指定具体模型，选定前显示「选择模型」并禁用创建。公共 `Menu` 按提供商分组，选中项带勾。按钮沿用 32px 高的 Input 外观。模型支持推理强度时，两项并排，窄屏改为上下排列。提交调用 `updateMember`。

编辑只能替换模型，不能清空回 Host 默认；既有账本里没有模型的旧记录仍按当时默认运行。改模型对活跃 Member 原地更新 live model selection，保持 Agent 与 Session 身份不变。后续请求使用新选择。纯展示编辑不重启。

会话换代是独立操作。确认后调用 `recycleMember`，以 Host 的结果为准。换代保留记忆和 Task 状态。

提醒区位于表单下方，通过 `memberReminders` 读取仍可能触发的提醒。每行显示可展开的内容、时间安排、状态、触发信息和取消按钮。`cancelMemberReminder` 返回取消成功后移除该行。已触发或取消的记录留在账本中。没有提醒或 Worker 执行记录时，在分组标题旁显示空状态。

每条 Worker 执行记录先显示引擎和单行任务预览。超出可用宽度时可点击，或按 Enter、空格展开 Host 提供的预览（最多 240 个字符）。第二行显示状态图标与文字、关联范围（Project、Thread 或 Task 的 Thread）和开始时间。当天只显示时分，同年省略年份。

标题显示实际条数。运行中和未确认的记录优先，剩余位置按结束时间从新到旧补齐至五条。运行中的记录超过五条时全部保留。

运行中可「停止」，已结束可「查看诊断」。状态未确认时，行内说明两项操作不可用的原因。

可见字、无障碍名、`aria-expanded` 与点击由同一个标志驱动——读作「收起诊断」的行，名字也是「收起诊断：{task}」；读取还在飞行中再按一次是收起，不会重读一遍。停止回执的终态压过快照，所以被停或失败的执行留在列表里、显示它真正到达的状态；读者换行之后迟到的应答，不会顶掉他已经打开的那份报告。

窗口之外没有第二个门：`worker:` 编号在这个界面上从不显示，Human 也就没有输入源，所以原先那个按编号查询的输入框整段删掉了——行内的诊断门是 Human 唯一的入口，按编号读取仍留给成员工具 `team_worker`。报告写摘要、失败阶段、结算记录的原生标识（或一句「没有记录」）、引擎记录仍能回答的有界片段（被扣下的只计数不显示），否则就写读不到的那一个原因。

Agent 卡片会话视图里，Agent 行的头像与文案整体是选择按钮。按钮读作 `打开 {name} 的会话`，点击不再退出 Team 模式。导航快照保留当前 Project/Thread，并叠加运行时字段 `memberSessionId`。同时附 `returnToSessionId`，两者均不持久化。再调用 `sessions.open(memberSessionId)`。
- `conversation` 影子此时让位。shipped 会话根在 Team 侧栏之间渲染这个 Member Session。任何显式 Team 导航（选工作区/Project/Thread）都会关闭成员视图，并恢复导航前的 Team 位置。页脚「对话」关闭成员视图，还原 `returnToSessionId`，再离开 Team。普通外壳不会停在成员会话里。

Member 换代时，Agents 面板观察这个 Member 的旧→新 Session 绑定。Agents 面板仅在嵌入页正是被观察的旧 live Session id 时恰好跟随一次。归档视图不跳转。

窄屏 rail 的内容图标自上而下：收件箱（`IconQueueOutlineRegular`）→ 任务看板（`IconChecklistOutlineRegular`）→ 分隔线 → Team manager（`IconSlidersTwoOutlineRegular`）→ 项目（`IconListPenOutlineRegular`）→ Agents（`IconAgentPresetOutlineRegular`），均为 16px。成员图标 rail 不用。

收件箱与任务看板图标是目的地，点击打开各自页面并请求展开侧栏；Team manager 图标直接打开 manager 目的地；项目/Agents 图标点击请求展开侧栏，并聚焦对应分区头部。

Agent 创建和编辑不管理 Project 参与关系。新建 Project 时只有 Human 负责人。未参与 Project 的 Member 仍可经 DM 联系。

「添加 Agent」用 `SegmentedControl` 切换「创建新 Agent」与「引入已有 Agent」，支持方向键并保留草稿。引入列表展示尚未加入当前 Workspace 的 enabled/suspended 成员，注明来源工作区（标出创建工作区），并在当前区已有同名 handle 时前置禁用「引入」且提示原因。

每行同时提供「复制配置」：切回新建标签页并预填说明、模型与能力配置（同名冲突时留空名称），便于为无关业务创建独立会话与记忆的新 Agent。引入调用 `joinWorkspace` 并复用重试请求；「编辑 Agent」弹窗同步展示所属工作区列表（标出创建工作区），并支持非乐观地直接加入其他工作区或撤出非创建工作区。撤出前在原处确认。

同一位队友加入其他工作区后会沿用原会话和记忆，能查看并参与该区所有项目。项目负责人需要另设。

确认归档时预览所有工作区受影响的项目、退回给你的任务编号和订阅。确认退出时只看所选工作区。检查失败可以重试。预览只给提示，不改派收件人。

行上的破坏性动作按上下文分档。非创建 workspace 显示「从此 Workspace 撤回」，确认文案陈述其他 workspace 的工作、session 与私有记忆不受影响。创建 workspace 显示「归档」，多参与时注明同时从其他 N 个 workspace 收起。仅属于单工作区的 Agent 行不加徽标；跨多个工作区共享的成员显示轻量 `跨 N 区` 标签（`title` 列出各工作区），名单完全由 Host 参与投影驱动。

名册行距为 2px，说明、加载与空状态使用 12px 字号和 18px 行高。可用宽度很小时，操作按钮移到身份信息下方。

嵌入的 Member Session 输入面就是 shipped composer 本身，不做任何修改。Team 不注册任何 member-session composer surface：没有 shadow、没有 trigger sources、没有 dock strip。键盘契约、命令与引用菜单、附件都与普通会话完全一致。

Team 是 shell 的一个 global panel，而不是与它们并排的另一个座位。它的行就是 rail 自己的行（`sidebar.panellist`，order 20，在插件入口下一行、与之等高，携带 Team 自己的 16px 单色标记），选中它就是进入 mode。被选中的那一行携带 shell 自己的 `aria-current='page'` 与同款底色，是比叶子标记高一级的 panel 标记。

Team 模式让 rail 与 shipped 新建会话按钮一同让位。两者指向的都是 profile 而不是 Team，而读者既然已经站在「团队」这个名字所指的页上，这一行也不再需要。于是模式成立时整条 rail 隐藏，离开即恢复。显隐不锚文案而锚模式属性与 shipped 的 `panelList` 类名子串，因为 SlotCore 摘不掉别的插件注册的列表行，入口文案又是本地化的；浏览器测试把转换两端都钉住。

模式回到普通对话的入口领起 browsing 座位：它在 `sidebar.workspaces` 最前，紧贴 shipped 品牌行之下、收件箱卡片之上，窄屏 rail 上就是 rail 第一枚图标。

这是 Team 控件**能合法站到的**离品牌行最近的位置。那一行在非 macOS 上本身就是 shipped 的新建会话按钮，在 macOS 上是窗口拖拽面，其标识整段 `aria-hidden`，既放不下第二个控件，也拿不出可访问名。

退出行是这一列里唯一「离开」而非「导航」的行，所以它永不携带 `aria-current`。它直接接管 shipped 的 New Session 那条 bar，而不是另立一行：模式本就把那条 bar 隐藏，于是同一位置在两种模式下都只有一条 bar、变的只是标签——同样的 38px 抬升石板、同样的 l3 发丝线，只是文案读作「对话」、图标指向返回。

它是浏览列的第一行，而已认证线让这一列从品牌行下方隔一个壳的间隙开始，于是石板落在 bar 的竖带之内，而不是压在它的上缘。

接管槽位就是接管那个盒，而不只是那个角色。这一行量出 shipped 那条 bar 量出的数：同样的 38px 高，280px 侧栏里同样从 12px 到 268px。那 4px 的横向内缩是 shipped 那条 bar 自己的——已认证线把它设成 paint inset 加那一根发丝线，0.1.x 线用的是固定的 2px——shipped 没声明 width，靠这个 margin 把一个拉伸的 flex 项拉进来。浏览器测试在同一次渲染里把石板与 bar 对比：高、x、宽相等，顶边落在 bar 的竖带之内，于是两种模式把一条 bar 放在同一个盒上，改任何一边都会被抓住，而不是靠眼睛看。

下方的浏览列直接站在壳的内容盒上：shipped 浏览区两侧都不声明内缩，座位也一样，于是卡片与列表上方的各行都收在列自己的边上。唯一越出这条边的是列表的滚动条槽与留白，而且只越到壳的滚动区为止——比这条边多 6px——于是那 10px 里 4px 留在内侧、各行收进 4px，而不是让侧栏横向滚动。

居中的是文案本身，而不是「箭头 + 文案」这一组。组居中依赖字形盒内的留白度量，而 CJK 与拉丁字形、各平台字体栈的留白并不一致——按盒算出的补偿在一个平台上对准，在另一个平台上就把整组墨压偏。所以这一行只居中文案（CJK 字形在自身 advance 内两侧对称，盒居中即墨居中），箭头脱离布局流，悬在文案左缘 6px 处，其盒内留白不再参与居中。

底部的 settings 座位（`sidebar.settings`）刻意留给 shipped 设置行，两种模式下都由它占着。Team 自己的设置页注册在 `settings.section`，因此仍能从它所属的侧栏抵达。原「成员」入口及其只读名册弹层就此退役：Agent 面板本来就列出每个 Member 及其动作，名册只是把那份名单只读地重述了一遍。

收件箱与任务看板按 2px 顶步组成跨 Workspace 全局组（收件箱距上方退出厚板 4px），下方以 1px 发丝线分隔范围。分隔线下方的 Workspace 选择器与当前 Workspace 的「团队管理」行沿用同样的 2px 步距，选择器带着自身字段外框保持同一节奏。

浏览座位不再自己画底部渐隐。DSH 把渐隐从浏览树搬进了壳的侧栏滚动区，由壳在区域底部向 slot 内容上盖一层 24px 覆盖层；座位里再画一条就是同一接缝上的第二层渐变——中段 alpha 叠加，横向范围也不同。journey 断言座位不绘制这种形状的覆盖层，壳自己的渐隐由宿主测试。

列表保留 shipped 列表的 16px 底距，让滚到底时最后一行浮在渐变上方——shipped 列表在壳的渐隐下同样是这个数。座位本身不留尾距，与 shipped 浏览区一致。

macOS 桌面这一侧不需要 Team 做什么：壳在那里关掉自己的渐隐，因为侧栏是半透明叠在窗口材质上的，不透明的底色渐变会糊成一块石板而不是渐隐。

## 收件箱（Inbox）

展开的侧栏和窄屏抽屉都把「收件箱」放在 Workspace 选择器上方。入口汇总所有可见 Workspace 的未读，不受当前选择限制。桌面折叠栏中，它排在「对话」之后。

宽窄两处用同一套方式标记未读：图标左上角一个点。数值取各可见 Workspace 的整片未读 Inbox 合计，mention 只是其中一类。为 0 时不渲染。没有未读就是没有这个记号，而不是画一个空点。点是 8px 的 `--dsw-alias-state-business-primary`。队列给「点名了这位读者」的 Thread 用的是同一种实心墨。于是同一个颜色走到哪里都还是「这需要你」。点外加 2px 所在表面的描边，描边是 `--team-mark-ring`。规则是：凡是自己上底色的表面，都把当下这层底色交出来。卡片在悬停与当前页时交，rail 按钮在悬停、聚焦与当前页时交。

这层底色是半透明的。环画两层：上层是这层底色，下层是所在表面不透明的底色。叠加结果正好等于控件此刻的真实表面。只画上面那层，等于在已经加深过一次的底上再加深一次，读者看到的是一圈晕而不是描边。这条规则只留给点：头像叠放改成彼此隔 4px，不再戴描边（见 [thread-and-composer.zh.md](thread-and-composer.zh.md)），因为一张脸没有底色可交。点所在的表面各自报上自己的底色：侧栏的点是 `--dsw-specific-sidebar-fill`（与 Agent 角标同色）。没有底色可交时两层同色，等于什么都没画。因此，点读起来是压在图标笔画上的一个记号，而不是与笔画糊在一起。卡片有底色时也一样。

点挂在图标自己的包裹层上。包裹层是 `.inboxMark`：`position: relative`、`flex: 0 0 16px`。两轴各 `-2px`。因此无论那枚图标坐在 34px 卡片里还是 36px rail 按钮里，点都落在同一个字形的同一个角上。在窄轨上，点也始终留在 rail 区域会裁剪到的那个 36px 控件盒内部。

数字住在宽窄两处的可访问名（`收件箱，6 条未读`）与窄轨悬停提示里。一次 hover 即得，侧栏本体永远不印数字。

Inbox 页作为屏上面孔时卡片/图标携带 `aria-current='page'`。窄轨那枚图标还带上卡片同款当前页底色。rail 没有文字，底色是 rail 唯一能说「你在这」的东西。被嵌入的 Member Session 覆盖期间，入口只是被记住的位置，不携带高亮。

`TeamConversation` 在 Thread | Project | Inbox | 任务看板 | `TeamWorkspaceOverview`（无工作区时为 welcome）之前渲染 manager gate。概览展示当前工作区的待办、项目和队友。在 Project 或 Thread 里再次选择当前工作区，会回到这个页面。选 Inbox 或任务看板会关闭 manager gate 并清掉 Project/Thread 面与彼此。从 Inbox 行进入 Thread 后，返回会落在该行 Thread 的 Project。

空工作区提供五套模板。有项目或队友时，点击「团队模板」再选择。「待我处理」只列出 Host 给出 `nextAction` 的未结任务，点击直达 Thread。看板读取失败时隐藏过期待办并提供重试。

可以选用当前工作区已有的可用队友或新建队友，再核对各项目分工。每个新项目默认建议一位队友与你共同负责。保存前可增减负责人、修改责任。复用保留原身份、模型和会话。在同一弹窗内重试会跳过已确认的写入，参数未变的步骤沿用原请求 ID。

### 页面框架与页头

页面走**共享对话座位**。座位包括：与 Project/Thread 相同的页头带、880px 居中阅读列、`clamp(18px, 3vw, 36px)` 边距、稳定 scrollbar gutter。页头除 h1 外还有一行计数。形态是分段而不是句子。分三段：Thread 数、页面真正关心的整片未读数、提及总数。未读数是 primary 600 墨色，两侧保持 secondary。提及总数仅当队列里真有提及时才出现。

分段之间只靠间距分隔，窄座位换行时不会把标点拖到行首。每一段本来就自带单位词。

### 两片与合并顺序

`TeamInboxPage` 为每个可见 Workspace 读取一份 Inbox 切片。`inbox-rows.ts` 的 `mergeInboxRows` 合并切片，先按直接通知数、再按最新 sequence 排序，最后以 Thread 或 Project ref 破平。Host 因直接通知而保留的行不能排在仅仅更新的行后面。

页面按 Host 的两片渲染。上段「需要我」是未读队列，页头那段计数只数上段。下段「最近活跃」是读者写过 Message 的 Thread：按最新活跃降序，跨 Workspace 合计上限 5，与上段不重复。两段共用同一个行组件。下段的行没有未读计数：零意味着不渲染胶囊，而不是渲染一枚写着 0 的胶囊。下段的行保留每一行都有的那条领起簇。打开页不确认任何内容（见 [Thread Attention 与 Inbox](../team-collaboration/)）。点开行的 durable Thread read 才清 marker 与徽标。

### 行结构

行是整宽的队列行（圆角 `var(--dsw-radius-lg, 8px)`），形态取自 shipped 双行结果行。左右 8px 内缩，共享 `--dsw-alias-interactive-bg-hover` 底色，焦点环内缩。排布是一个 grid。第一轨属于这条 Thread 上的人，宽度就等于画出来的那个簇，另加行内 8px 间距。

领起簇挂在行里面，每一行都有，无论有没有未读。为计数预留的槽位在没有未读的 Thread 上永远是空的。簇与所领起的身份行按几何中心对齐，不按基线。Human 那一枚画的是图片，浏览器把替换元素的基线读成图片下边缘。按基线对齐会把这行身份行压下去 4px，整行也跟着高 4px。首字母领起的行纹丝不动。shipped 双行结果行的 `.searchResultHeading` 也是把自己的标记居中在自己的标题行上。

行说的每一句都从下一列起。身份行、身份行下方的摘要、上方的段标题共用同一条左缘，距行缘 34px。每一行只画一张脸时如此，段标题也内缩到这一条。真带叠放的行按每多一张脸右移 14px——18px 的圆压住前一枚 4px。这是行自己画出来的宽度，而不是别行为最宽簇预留的宽度。而改前一行有两条（计数与摘要 8px、溯源 34px），段标题还有第三条。

### 信息顺序

行承载 Human 定死的信息顺序。

(0) 每行以**「谁在这条 Thread 上」**领起。Task 有活跃 Claim 所有者时画那套叠放。叠放用 Project feed 的原话 `claimers`。判定与上文 Thread 入口行同一条：未 released 的 Claim、Task 处于 in_progress/in_review、按 Claim 顺序去重。没有活跃所有者时回落到这一行时刻背后的人。`newestActor` 是关于这条 Thread 唯一已知的事。两者都由 Host 解析好，行不必自己拿 Member 名册。同一 Thread 在两段里画的是同一个簇。

(1) 身份行——Project 用 13px/20 primary 600 领起。屏幕上的行跨了不止一个 Workspace，前面才加 `workspace / `。taskful 时后面接同一枚发丝线 chip `Task #N`，再接这个 Task 当下的状态。

状态画在号码已经在的位置，说的是 Task 自己的状态，不是 Thread 的：8px 状态点 + 11px 状态词，相隔 4px。Thread 头部那枚 Pill 用的就是这一对。它跟溯源同处一个被压成一行的文本串，所以窄座位把它和 Project 名、号码一起缩短，而不是给它单独挖一个洞；只作讨论的 Thread 既没有 chip 也没有状态。

这一行**保持为一个文本节点串**。分隔符本身就是独立文本节点。拆成多个样式化子项会丢掉控件可访问名里的空格。同时身份行用省略号压成一行。窄座位缩短溯源，不把一行折成三行。`overflow: hidden` 保证比座位还宽的 Project 名不会把滚动条推进共享 timeline。

身份是队列读者扫读的对象，整行的墨色由身份承担。改前摘要拿着最重的墨，身份反而最轻。一页读下来是十段黑字，而不是十个条目。

(2) 计数胶囊收在身份行右端、与时刻相隔一个行内间距。身份行右端用的是共享计数胶囊（见「计数胶囊」）。Thread 点名了这位读者时是实心底色，只是有新动静时用**完全相同的几何**画成 `--dsw-alias-border-l2` 发丝线。于是两种未读共用一套语法，只靠墨色区分。Thread 再次被点名时行也不会跳动。计数超过 99 显示 `99+`，其中的提及拆分经胶囊自身的 label 抵达读屏与 hover。行的可见文本始终是 Thread 本身，不再有第二枚可见计数。

(3) 下方的摘要——Host `previewText` 的开首行先投成纯文本，再按 120 字截断。13px/20 secondary。落在身份行自己那一列，只占一行。

(4) 最新时刻跟在计数之后收在身份行末端，11px tertiary `tabular-nums`。时间形态见「排版体系」表的 Inbox 行时间。精确本地 `YYYY-MM-DD HH:mm` 挂在元素的 `title` 上。

这条身份行自己是 size container。计数胶囊下限 18px、8px 间距与时刻 28px，合计 62px。两位计数时 70px。线宽不足时整个不绘制时刻。装不下两者的队列行留住计数与自己的边界，不把时刻挂到边界之外。行仍是两行形态，精确时刻由 Thread 给出。

### 段计数与行激活

每个段标题自带本段的条数：队列的条数，以及被截到五条的「最近活跃」实际在屏上的条数。条数同样内缩到 34px 的列上。点击行选择该行 Workspace 并打开 Thread。

### 状态与订阅

空态讲共享空态语言：与 Project/Thread 同一套 13px `strong` 标题 + 12px 提示。文案是「收件箱是空的」+「你参与的 Thread 有新活动、或有人提到你时，会出现在这里」。loading/error/retry 复用共享对话类。后台刷新失败保留行，以 `role='alert'`、`--dsw-alias-state-error-primary` 报告。

队列被截断时在列表结尾说明。Host 报告返回页之外仍有未读 Thread 时，该段以「未读 Thread 多于本页显示的上限；读完上面的之后，其余的会继续出现在这里」收尾——整页不会读成全部队列。读取失败时保留上一次判断，与保留的行一致。

Inbox 页打开时订一次无 scope 的 changes，唤醒重拉列表，离开即停。徽标同法订阅，唤醒只重拉合计（`limit: 1`），绝不拉列表。

徽标还会在每次 durable read 完成后直接刷新。Host 的 changes 对 read 刻意不唤醒：read 不改变任何共享 projection。这个 read 消费了读者自己的未读，含 mention marker。两条 read 路径都算：Thread 页与 Project 的 Main stream 动的是同一个私有 watermark，Host 的两段 Inbox 都由它派生，所以只听其中一条的徽标，会让某个 Project 的未读在消费它的那次 read 之后继续留着。

## 任务看板（Task board）

全局看板在选中的 Workspace 范围内提供「全部任务」「待我处理」「我负责或执行」三个筛选，数量随范围更新。动作标签说明是待安排、执行 Claim 还是验收交付。如果当前轮到其他人验收，即使读者也有验收权限，仍会显示默认验收人。剩余 Claim 全部完成后，待验收卡片标明谁已交付。负责人也参与交付时，两个角色共用一个头像。

「任务看板」入口是收件箱入口的兄弟：宽栏上是工作区选择器之上的一张卡片，自带 checklist 图形，墨色与收件箱同档（tertiary），桌面折叠栏中排在收件箱之后。它打开唯一的跨 Workspace 看板（`TeamTaskBoardPage`），把所有可见 Workspace 的 open Task 分进三个未完结状态列，卡片沿用 Project 看板的语言——状态点、编号、主题、负责人、待验收徽标——但不带 Project 看板的未读徽标，那仍是 Project 面上按 Thread 计的未读事实。

空态规则与 Project 看板同一条：没有 open Task 时只留空态文案，列头不与之并立。卡片打开 Task 的 Thread 层；页面在屏时它的侧栏行携带 `aria-current='page'`——其下的工作区选择器绝不携带。
