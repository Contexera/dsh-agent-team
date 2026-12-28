# DSH 发版兼容性认证

[English](dsh-release-compatibility.md) | 中文

本文定义外部 `dsh-agent-team` bundle 跟进 DeepSeek Harness（DSH）新版本的固定流程。目标是让一个 DSH 版本只有在实际证明可以安装、组装和运行后，才被声明为受支持版本。DSH 发版触发兼容性认证，不自动触发 Team bundle 发版。

本文不定义 Team 行为。Team 行为仍以 `packages/` 源码和测试为准。DSH 接口以相邻 Harness checkout 的源码、测试和发布包为准。

## 1. 触发条件

出现下列任一情况时，执行一次认证：

- DSH 发布新的正式版或预发布版。
- Team 新增、修改或移除了对 DSH 的 Host、Remote、Client、slot、preset、Session、Workspace 或 Storage 依赖。
- 用户报告 Team bundle 在某个 DSH 版本上安装、启动或进入 Team mode 失败。

只更新 DSH 的说明文档而不改变已认证版本范围，不需要执行认证。

## 2. 版本事实与支持规则

### 2.1 Team 版本与 DSH 版本

Team bundle 的版本独立演进，遵循 Team 自身的变更。Team 版本不与 DSH 版本机械同步。原因是两者可以独立变化：

- 已有的 peerDependencies 已覆盖候选 DSH，认证通过后只需记录认证结果，不需要发布 Team；
- Team 修复缺陷或增加功能时需要独立发布，不能等待 DSH 发版；
- 一个 DSH 版本可能需要多次 Team 修复或没有任何 Team 改动。

DSH 兼容性由根 `package.json` 的 peerDependencies 和本文件的已认证基线表达。不由 Team bundle 的自身版本号推断。仅兼容性范围变更而没有功能改动时，仍需发布一个新的 Team bundle 版本。用户只能从已发布包取得新的 `package.json`。

### 2.2 唯一版本依据

认证对象是 DSH 的不可变 GitHub release tag，以及该 tag 发布的同一组 npm 包，例如 `dsh-v0.1.1-rc.2`。

检查时同时记录：

- GitHub release tag、发布日期和 release notes；
- `@deepseek-ai/dsh` 版本；
- Team 直接 peer 的 DSH 包版本；
- 实际安装后是否只有一套同版本的 DSH 依赖图。

不要用 npm 的 `latest` tag 判断“最新 DSH”。DSH 的当前预发布版本可能只挂在 `next`，而 `latest` 仍指向较旧版本。

### 2.3 npm 预发布版本规则

npm 的 prerelease 版本范围不是普通的连续区间。比如：

```text
>=0.1.0-rc.8 <0.2.0
```

不匹配 `0.1.1-rc.2`。包含 `0.1.0-rc.8` 的比较器只会启用同一 `0.1.0` 版本基线上的预发布版本。

因此，不允许根据主版本号相同就假定兼容。也不允许用过宽范围掩盖未经验证的版本。只有候选 DSH 不在当前 peerDependencies 范围内、且认证通过时，才将根 `package.json` 内全部 `@deepseek-ai/dsh-*` peerDependencies 一起更新到新的版本线。随后发布新的 Team bundle。它们必须保持一个可解析、无嵌套旧版 DSH 包的依赖图。

### 2.4 dist-tag 跟着宿主线走

一个 bundle 只有在宿主装得上它时才有用。bundle 的默认安装解析 npm `latest`，而 DSH 的默认安装解析 DSH 自己的 `latest`——后者可能整整落后 `next` 一个候选版本。

因此，只有当某个版本的声明区间接纳「DSH `latest` 解析到的那个版本」时，`latest` 才可以指向它。认证把下界抬过那个版本时，把新版本发到 `next`，`latest` 留在最后一个区间仍接纳它的版本上。

等 DSH 自己的 `latest` 走到认证线，再把 `latest` 移过去。判断依据是注册表，永远不是本机正在跑的那条线。

## 3. 认证流程

### 3.1 发现与初步评估

1. 用 `gh release list --repo deepseek-ai/deepseek-harness` 确认最新发布 tag 和发布说明。
2. 对比上一个已认证 tag 与候选 tag 的提交和改动文件。
3. 优先审查本 bundle 消费的接口面：
   - Host：Agent、Agent preset、Session、Workspace、Storage、Sandbox；
   - Remote：Typert protocol、API remotes；
   - Client：runtime、module loader、slots、sidebar、layout、conversation、workspace、locale；
   - Team preset：tools 和 permission preset。
4. 将变更分为“无关”“需要回归验证”“疑似接口不兼容”。疑似不兼容先定位到具体的上游公开接口和本仓库调用处，不能只依据 release note 下结论。

发布说明只用于确定审查重点，不能替代源码和运行验证。

### 3.2 建立隔离认证环境

认证必须使用候选 tag 的独立 Harness checkout，不能切换日常开发用的 `../deepseek-harness` checkout。

```text
日常开发目录
├── deepseek-harness/                 # 保持当前开发状态
└── dsh-agent-team/

认证临时目录
├── deepseek-harness-<tag>/           # 固定在候选 release tag
└── dsh-agent-team-compat-<tag>/      # Team 源码的隔离副本
```

在认证 Harness checkout 中先完成其自身的构建，使 Team 的 TypeScript facade 指向候选 tag 的实际声明文件。不要把旧 checkout 的 `lib/` 或 `node_modules` 当作候选版本的构建结果复用；这会掩盖声明或运行时不兼容。

在该 checkout 中执行 `pnpm install --frozen-lockfile` 并完成构建。先跑 `pnpm run build:lib`。测试会加载的 native system addon，用 `pnpm run build:native-system` 构建。浏览器车道需要的 `apps/web/dist`，用 `pnpm run build:web` 构建。

在隔离 Team 副本中安装依赖，让所有命令都指向候选 Harness。链接脚本从候选 checkout 建立包链接和 Team 自身的引用，不要复制日常开发目录里的链接。

```sh
export DSH_HARNESS_DIR=deepseek-harness-CANDIDATE
corepack pnpm install --frozen-lockfile
node scripts/link-harness-packages.mjs
node scripts/sync-paths.mjs
npm run generate:typert
npm run typecheck
```

将 `CANDIDATE` 换成实际 checkout 的目录后缀，后续认证命令也在同一 shell 中执行。Typert 生成结果必须稳定。若结果变化，先审查生成物和 Remote contract，再决定是否修改 Team 源码。不要手改 `packages/agent-team/lib/typert.*`。

### 3.3 自动验证

先运行与变更面匹配的窄测试，再至少运行：

```sh
npm run build        # 套件中的 preset 行加载各包的 lib/，不是 src/
npm test
npm pack --dry-run
git diff --check
```

以下能力必须有通过证据：

| 能力 | 验证结论 |
| --- | --- |
| Host 恢复 | JSONL 与 SQLite 下的 Team ledger、Member 创建、挂起、恢复和移除正常。 |
| preset 隔离 | `team-member` 可挂载，普通 Session 不获得 Team tools 或 guidance。 |
| Remote | Host face 能生成，Client 能 mount generated Remote。 |
| Client slot | Team mode 进入、退出和三处 shadow 的恢复正常；不重声明 `sidebar.workspaces.directoryFlow`。 |
| 发布布局 | 打包后的根 bundle 可以通过真实 profile 安装，未依赖源码 symlink。 |

### 3.4 浏览器组合验证

只要 bundle、Client module、Remote activation、slot 或 DSH Client 包发生变化，都必须运行：

```sh
npm run test:browser -- --deep
```

该命令必须在候选 Harness checkout 上运行，并验证：

```text
普通 DSH Session ──进入 Team mode──> Team 页面可用
       ▲                                  │
       └────────退出 Team mode────────────┘
```

最少覆盖：

- Remote mount 后 Team UI 注册；
- Team mode 的进入、刷新恢复、退出和普通 DSH surface 恢复；
- Project、Thread、Member 等已有主流程；
- 390×844 窄屏无横向溢出，键盘焦点与对话框可用；
- 普通 Session 没有 Team tools、Team guidance 或 Team UI。

浏览器产物按 `docs/development/generated-and-seams.zh.md` 处理，不提交日常截图和临时 Harness 测试文件。

### 3.5 安装依赖图验证

候选 DSH 不在当前 peerDependencies 范围内时，在一个空目录中，使用候选 DSH 和更新后的已打包 Team bundle 做一次安装解析。确认：

- npm 或 DSH plugin 安装不报告 peer dependency conflict；
- Team 的每个 DSH peer 都由候选版本满足；
- 不出现被 Team 拉入的第二套 rc.8 或其他旧版 DSH 包；
- 用发布布局启动的实际 profile 通过浏览器验证。

### 3.6 升级可行性

3.3–3.5 各节的证据都建立在**新建** Session 之上。新 Session 以候选版本的原生格式写入，从不经过 released-format 迁移。

因此有两类失效对这些验证是隐形的。两类都已经发布过。一类是 Member preset 行的配置与其 plugin schema 不再匹配，只在运行时显形。另一类是旧 artifact 内容被候选版本的迁移审计拒绝。

只要候选版本改动了 Session 格式、message source 词表或任何随包 preset 行，就要补上这两项检查：

- **带已有历史的升级。** 取一个已经按上一条已认证版本线写入过 Member Session 的 profile，其中至少包含一个 rollover 世代。在候选版本下打开这些 profile。每个 Session 都必须能加载。出现拒绝就是 release blocker，而不是数据问题。该审计是 fail-closed 的，且不改动源 artifact。记录检查过的 artifact 数量与逐个结果。
- **已发布产物的存活面。** 判定当前已发布的 Team bundle 在候选 DSH 上是否仍然可用，而不只是候选 bundle 可用。在一个空目录里把已发布版本装到候选 DSH 上。启动它，实际走一次 Member 创建。这一项决定发版紧迫性。当 npm `latest` 已经指向候选版本，一个不兼容的已发布 bundle 会直接打断全新安装。这使本轮成为 release-blocking，而不是例行跟踪。

第一项检查背后有一个长期陷阱：自定义 Session message source kind。`@deepseek-ai/dsh-llm` 把 `MessageSourceMap` 记为可合并扩展的 sum type。released-format 迁移审计只准入一份封闭且 build-static 的 source kind 列表。声明新 kind 的插件写出的日志，会被下一个格式世代整体拒绝。

这个陷阱还有**后半段**。该审计同时把 `plugin` source 的成员钉死为 `kind`、`plugin`、`form`、`sections`、`summary`。把同一份载荷改挂到已准入的 kind 之下，仍会因任何自造信封字段而失败。

两半都是 fail-closed，且报的是不同错误。认证证据必须跑通本包实际产出的 source，而不只是它们声明的 kind。

正确做法是把插件语义编码进已准入的形状。结构化载荷用 `form: 'snapshot'` 下的具名 `{ name, text }` sections。人类可读单行用 `form: 'notice'` 下的 `summary`。其余散文放进不受约束的 model-facing 正文。

section 的 `text` 是插件自己的字符串，会被逐字读回。列表要编码成 JSON，不要用分隔符拼接。路径或名字本身就可能包含那个分隔符，拆开后会还原出与写入不同的值。

自造成员没有通用槽位。上游 `compact` 插件是靠为其 plugin id 开特例才拿到一个。确实需要自造成员的插件应当向上游提出该需求。

### 3.7 并存的另一套 Team 实现

Harness 随附一套自己的 Agent Teams：`@deepseek-ai/dsh-agent-team` 及其 model-facing 工具插件 `@deepseek-ai/dsh-tool-agent-team`，由 base bundle 无条件挂载（`packages/bundle/base/cordis.patch.yml`，`maxTasks: 256`）。

DSH `0.2.2-rc.2` 把它们从原先作为独立 experimental profile bundle 发布的 `dsh-experimental-agent-team` / `dsh-experimental-tool-agent-team` 改了名，这套功能不再是 experimental，每个 `0.2.2` profile 都会带上它。

它是与本 bundle 竞争的另一套 Team 实现，不是本 bundle 依赖的扩展点。

它与 DSH 的 subagent 控制工具（`send_message`、`list_agents`、`wait_agent`、`interrupt_agent`）配合，注册自己的共享任务工具族（`team_task_create`、`team_task_get`、`team_task_list`、`team_task_update`），自带任务、store 与 client 面板。

本 bundle 的二十个工具里，`team_view`、`team_inbox`、`team_thread`、`team_message`、`team_task`、`team_attention`、`team_dm`、`team_subscription`、`team_reminder`、`team_switch_workspace` 与 `team_worker` 是十一个 Member 工具，在 `team-member` preset 内注册。

另外九个服务 Team manager：只读的 `team_overview` 与 `team_models`，加上 `member_create`、`project_create`、`project_owner`、`project_update`、`member_update`、`member_state` 与 `member_workspace` 七个写操作，都只在隔离的 `team-manager` preset 内注册，普通会话不会组合它。

因此认证跑在两条官方 row 都在的 profile 上，两套实现靠 preset 边界而不是靠「不存在」分开：本 bundle 的 registry、preset 与工具族都在自己隔离的 group 内，普通会话继续组合宿主的 `standard` preset 与官方工具族。

把两个工具族混进同一个会话，或把本 bundle 的 row 挂两遍，属于不支持的组合：两套 Team authority 会以同一套概念写同一批对象，而它们之间既无共享权威也无命名规则。

一个 profile 只选一套 Team profile。

Member 工具策略测试在 Member 激活前或激活后挂载真实的官方 Team service 和工具插件。Member 只使用声明的工具完成模型回合，拒绝官方工具调用，并能在插件保持启用时恢复。普通 Agent 仍保留官方工具与身份。

必需的 `subagent:identity` 上下文，以及根 Session 启用官方 Team 模式时的 `team:policy` 提示，仍会进入 Member 上下文。完整混合 profile 的共存运行尚未认证，工具检查不代表通用插件兼容；本地过滤的限制见 [Tools and preset](architecture/tools-and-preset.zh.md)。

## 4. 认证结果与发布门槛

认证完成后，按以下结果处理：

| 认证结果 | 后续动作 |
| --- | --- |
| 候选 DSH 已在当前 peerDependencies 范围内，且全部验证通过 | 在本文件记录已认证基线和验证证据；不修改 manifest，不发布 Team。 |
| 候选 DSH 虽在范围内，但区间内出现了破坏性宿主变更，使 peer 仍会放进本 bundle 已无法运行的宿主线 | 同样把 peer 移到候选版本，并等 npm 有了该版本再发布：已发布的版本不能声明自己装不上的线，也不能声明自己在上面已经坏掉的线。 |
| 候选 DSH 不在当前 peerDependencies 范围内，且全部验证通过 | 原子更新所有 DSH peerDependencies、兼容性文档和 Team 自身版本，完成安装依赖图验证后发布 Team。 |
| 验证未通过 | 不扩大 peerDependencies，不发布 Team；按第 5 节记录和处理。 |

扩大 peerDependencies 并发布时，必须同时满足：

1. 已完成候选 tag 的源码评估；
2. Typert 生成、类型检查、测试、构建、打包检查均通过；
3. 真实 browser composition 通过；
4. 安装依赖图无 peer conflict 和嵌套旧版 DSH 包；
5. `package.json`、`docs/architecture/host-authority.zh.md`、`docs/development/environments-and-install.zh.md` 和 README 中的兼容性表述一致；
6. 认证使用的临时 checkout、profile、测试文件和截图不进入提交。

不要先放开版本范围，再补验证。

## 5. 未通过时的处理

| 现象 | 处理 |
| --- | --- |
| 只有 npm peer conflict | 不声明支持候选 DSH；修正 peer 范围的策略后重新解析和验证。 |
| 类型检查或 Typert 失败 | 定位上游接口变更和 Team 调用点；修改 Team 源码与测试，重新执行完整认证。 |
| browser composition 失败 | 按 Client module、Remote、slot、普通 DSH 恢复四个边界定位；不得用私有 shipped UI 或兼容 fallback 绕过。 |
| Session 或 Storage 恢复失败 | 先确认 DSH 是否声明了持久化格式变更；不为 Team ledger 增加静默兼容读取或 fallback。 |
| 上游公开接口不足 | 在本 bundle 内选择可维护的替代设计，或单独提出 Harness 接口改动；不要修改 Harness shipped defaults 来迁就 Team。 |

失败结论应记录候选 tag、现象、受影响接口、复现命令和下一步。不把未经验证的推断写成兼容性结论。

## 6. 当前基线

当前 Team bundle 的已认证基线是 DSH `0.4.0-rc.1`；以下几段保留产生前几条基线的历史。

DSH peers 正好声明这条已认证线：`>=0.4.0-rc.1 <0.4.1`。`engines.dsh` 与之相同。后续版本需要单独验证。

被移除的 `@deepseek-ai/dsh-invariants` peer 同样随它指名的 registry row 一并删除：invariant companion 此后自持校验。

Team 的直接运行时依赖是 `@botiverse/oar`、`yaml` 和 `zod`，与 Harness peers 分列。Worker 运行时通过 OAR 启动引擎并读取其运行记录。

`zod` 用精确锁（`4.6.6`），不是区间。Typert 生成会把本 bundle 的包放进宿主工作区做类型分析，而 DSH `0.4.0-rc.1` 的 bundle 声明的正是这个精确版本；此处用 caret 会解析出第二份拷贝，把 `ZodType` 劈成两个互不兼容的声明。所以 zod 的每次补丁都由认证那一轮有意识地移动这个钉，而不是靠 caret 漂移进来。

Team 的 SQLite 后端源自 `0.2.2-rc.1`，随源码维护。测试使用 `0.4.0-rc.1` 的 `@deepseek-ai/dsh-storage-sqlite` 作为字节兼容性参照。

本基线取代的 `0.1.5-rc.1` 认证覆盖 Typert 生成、完整类型检查、499 个测试（1 个跳过）、构建、打包检查、lint，以及真实 browser composition（外部发布布局安装、Remote mount、Team mode 进入与退出、普通 DSH 恢复），peers 为 `>=0.1.5-rc.1 <0.1.6`。

`0.1.5-rc.2` 随后在同一 peer 区间上认证，manifest 无改动。

本 bundle 对该线的依赖是结构性的，不是偶然的。候选版本只要改动以下任一项，就是 peer 范围变更，而不是 patch：

- 根 `main` slot 以 keyed 条目注册（key `conversation`、priority `-100`），并经 `renderSlot('main', {}, { entryKey: 'conversation' })` 渲染。
- Session 经 handle API 访问（`open(id, 'read')` + `read()` + `close()`，`stat()` 返回 header 快照）。
- Member preset 的 `dsh-persona` 行把配置放在 `prefix` 下。
- `team-member` preset 以 `@deepseek-ai/dsh-agent-preset` 声明行与其 `@deepseek-ai/dsh-agent-preset-registry` 并列，落在 Team 自己的 `isolate` group 内。
- 本 bundle 写出的每条持久 message source 携带生产者自身的 kind；退役的 `{ kind: 'plugin', plugin: … }` wrapper 在写入时即被拒绝。

preset 组合没有编译期或单测守卫：Member 类 spec 用的是合成 preset。某个行的配置与新 plugin schema 不匹配时，只有在真实 browser journey 里才会暴露：此时类型检查、单测、构建全绿，而所有 Member 都以 `preset "team-member" failed to mount: … $.prefix missing required value` 激活失败。

把 `npm run test:browser` 当作随包 preset 行的认证闸门。

§3.6 补上了上述检查的一个盲区：它们的证据都来自**新建** Session，而新 Session 从不经过 released-format 迁移。

迁移拒绝是 fail-closed 的，且不改动源 artifact 一个字节。后果是 Session 读不出来，而不是数据损坏。不兼容的已发布 bundle 对安装期检查同样不可见，只在创建 Member 时显形。

当 npm `latest` 指向候选版本时，这两类都是 release-blocking。

存量历史的升级可行性是**实测**的，不是假定的。0.1.5 候选版的封闭 source-kind 审计会拒绝已发布线写出的每一份 Member artifact。此后 bundle 携带的启动期修复在本机全量 store 上修复了 44 份被拒 artifact。6 份因 Session 结构缺陷未动。没有向任何既有 artifact 写入一个字节，第二次遍历零发布。

### DSH 0.1.7-rc.1

DSH `0.1.7-rc.1` 已认证，并推动基线前移。全部 `@deepseek-ai/dsh-*` peers 从 `>=0.1.5-rc.1 <0.1.6` 整体移动到 `>=0.1.7-rc.1 <0.1.8`：比较符只在自身 base tuple 上开放预发布，旧区间够不到任何 `0.1.6` 或 `0.1.7` 切点。被移除的 `@deepseek-ai/dsh-agent-presets` peer 随其指名的包一并删除。

本轮由两处上游契约变化驱动，且都需要源码适配：

- **preset 体系被替换。** 经 `@deepseek-ai/dsh-agent-presets`（`roots`/`trust`）的文件系统发现已移除；preset 改为声明行——host 级单例 `@deepseek-ai/dsh-agent-preset-registry`，加上每个 preset 一行 `@deepseek-ai/dsh-agent-preset` 声明（`config: { id, plugins }`）。
- **Team 的声明行随之迁移。** `cordis.patch.yml` 在同一个 `isolate: { agentPresets: true }` group 内声明注册表（`default: team-member`）与 `team-member` 定义行，把退役 roster 的条目列表原样内联为 `config.plugins`。包括两处 `!!js` 平台表达式，其语义由 preset 对子表达式的推迟求值保留。
- **Host 调用点一个未动。** `agentPresets` 服务调用面未变；`preset-roster.ts` 与 `preset/` 目录是删除而不是改写，浏览器通道的 overlay 携带同样的行。
- **Session format V4 要求生产者署名的 message source。** jsonl 写入路径以 `format v4 message requires a producer-owned source kind` 拒绝 `{ kind: 'plugin', plugin: … }`，因此本 bundle 的九个写点改为写入三个生产者 id 作为 kind。
- **released V3 历史无需在磁盘上改写。** 读时转换把每个 wrapper 改名为 `plugin:<producer>`、保留 `form`/`sections`/`summary`。读侧对全部三个 id 的两种形状按精确身份识别，绝不用 `plugin:` 前缀判定：同一份日志里还有保留自身 kind 的第三方行。

启动期修复（`session-remediation.ts`）在同一变更中移除，已经 Human 批准：它发布的正是 V4 写入拒绝的 wrapper，留着会主动制造读不回来的文件。

它针对的 0.1.5 前自定义 kind 在读时转换之前就被 released v2→v3 迁移链拒绝。确定性的 `session-refused` 激活失败现在在每次重启重试中报告同一失败，而不再被修复。

还有一处变化不需要改 bundle 源码：rc.1 把 `IconUserOutlineArtwork` 的路径重画到半像素网格上，没有改名、没有改 wrapper，因此 `settingsAction` 图标的 `data-content` 指纹从 `612cfab9` 变为 `68b4b343`。

### DSH 0.1.7-rc.2

DSH `0.1.7-rc.2` 在同一 peer 区间上认证通过，manifest 无改动。候选版本落在 `>=0.1.7-rc.1 <0.1.8` 之内，因此按 §4 记录基线而不移动 peer，所有版本位仍指向该区间下界。tag `477b4f42`（2026-09-24）在 npm 尚未发布它时就完成认证：当时 `next` 仍指向 `0.1.7-rc.1`。

本 bundle 引入的符号没有被删除或改名。peer 包内的差异是 213 个非文档文件。差异集中在 bundle 组合进去的随包 Client 界面：`ui-primitives` 55、`ui-conversation` 22、`ui-workspace` 15。`session-format-catalog`、`session-persistence` 与 Typert 协议只改了 manifest，因此不重新触发 §3.6。

两处上游变化止步于测试 fixture，都没有改动 bundle 源码。随包 layout 与 sidebar 现在 inject `shortcuts` 服务，接管测试台因此提供两个父级都需要的空 catalog 与空注册器。

sidebar 自身的标记也变了：logo 行多了 `data-window-drag`，新会话图标与文字被重新包进 mask/content 结构。这一轮用容器快照把这两处细节折叠成同一形状，以便对认证区间内每个切点成立；该快照后来随非必要测试的清理一并删除：它只是复述上游界面标记，行为已有角色断言覆盖。

认证树上的证据：`npm run typecheck`、`npm test`（741 通过、1 跳过）、`npm run lint`、`npm run build`、`npm pack --dry-run`（251 文件）、`npm run test:browser`（4 条 journey）。

### DSH master 21638c5631（0.2.0 预发布同步）

这是一次**预认证，不是基线**。上游把尚未发布的插件生态线并进了 `master` 但未打 tag：冻结提交 `21638c5631`（2026-09-27，`Merge PR #5282`，`dsh-v0.1.7-rc.2` 之后 155 个提交）处 `apps/cli` 仍声明 `0.1.7-rc.2`，rc.2 之后也不存在任何 `dsh-v*` tag。

§2.2 的依据是「一个不可变 tag + 它发布出去的那套 npm 包」，这个候选两者都没有，因此本轮什么都不动。基线仍是 `0.1.7-rc.1`，各版本位继续指向区间下界，CI 的 harness tag 不变，peer 移动等带 tag 的 `0.2.0`。

认证仍然做了，为的是提前知道这条线是否破坏 bundle。结论是不破坏：没有符号被删除或改名，bundle 源码零改动。唯一必须动的是生成物——对着候选跑 `node scripts/sync-paths.mjs` 吸收了上游新增的 13 个 path alias（507 个 Harness mapping）。它保持未提交，因为已提交的 facade 必须继续与 CI 重新生成它们所用的基线 tag 一致。

确认可忽略：

- `SessionRow.displayTitle` 语义变化（本 bundle 不渲染 session row），以及 fork 上新增的可选 `onCreated`。
- `ui-primitives` 新增的可选 `focusDelayMs` 与新导出 `pointerModality`；输入契约新增的 `submit(mode, source?)` 不被 `TeamComposer` 消费。
- `productAnalytics` 服务在 web 组合里是 disabled。
- `bundle/base` 新增的 `otel` 行与 `bundle/web-app` 新增的 desktop-only 遥测行取代了原先已 disabled 的 `time-context`/`schedule`/`ui-schedule` 行。本 bundle 挂的是自己的成员时间上下文。
- `ui-sidebar/SidebarRoot.tsx` 未被改动，bundle pinning 测试依赖的 panelList 锚点仍在。

§3.6 未被重新触发。`session-persistence` 与 `session-format-catalog` 源码零改动（只有 `session-telemetry*` 变化），source kind 与写入路径规则未变，bundle 挂载的每个随包 preset 行源码改动均为零。

认证树上的证据：`npm run typecheck`、`npm test`（778 通过、1 跳过）、`npm run lint`、`npm run build`、`npm pack --dry-run`（260 文件）、`git diff --check`、`npm run test:browser`（5 条 journey）。

认证时 npm 的 `latest` 与 `next` 都指向 `0.1.7-rc.2`，`alpha` 指向 `0.1.7-alpha.2`。

### DSH 0.2.0-rc.1

DSH `0.2.0-rc.1` 已认证，基线随之前移；它就是上一节预认证所等待的那个带 tag 的正式发布。tag `4878cdab`（2026-09-28）位于 `dsh-v0.1.7-rc.2` 之后 261 个提交，历史中含 `21638c5631`，根与 `apps/cli` 的 manifest 声明 `0.2.0-rc.1`。

认证时 npm `next` 已指向它，而 `latest` 仍指向 `0.1.7-rc.2`，因此本轮不构成 release-blocking。

候选落在 `>=0.1.7-rc.1 <0.1.8` 之外：比较符只在自身 base tuple 上开放预发布，该区间够不到任何 `0.2.0` 切点。因此按 §4 执行原子移动：45 个 DSH peers 全部移到 `>=0.2.0-rc.1 <0.2.1`，CI harness tag 移到 `dsh-v0.2.0-rc.1`，Hoplite tag 与各版本位点一并更新。

**声明的 peer 区间决定 bundle 能否挂载。** `loadProfileDirectory` 对每个 bundle manifest 调用 `evaluatePluginCompatibility`，peers 不接纳运行宿主的 bundle 会被放进 `skippedBundles`。

每次启动都会对每个被跳过的 bundle 往 stderr 打一行 `dsh: skipping profile bundle "<name>": <reason>`；peer 不匹配时该 reason 载有那条点名插件管理器与 `dsh plugin allow-version` 的兼容性警告。旧区间下候选什么都没挂上——五条 browser journey 全红于 Host 服务缺失与 Client 模块缺失——这是区间闸门，不是源码不兼容。

本 bundle 引入的符号没有被删除或改名，源码零改动。peer 包内的差异是 680 个非文档文件，集中在 bundle 组合进去的随包 Client 界面（`ui-chat` 34、`ui-primitives` 22、`ui-settings-account` 20、`ui-workspace` 17）。

§3.6 未被重新触发。`session-persistence` 与 `session-format-catalog` 只改了 manifest，Session 侧源码改动是 `session-telemetry*` 与 `session-log-deepseek`，bundle 挂载的每个随包 preset 行源码改动均为零。

Client 占用的五个 slot 座位（`sidebar.workspaces`、`main`、`sidebar.settings`、`sidebar.footer.action`、`settings.section`）不在任何改动行内。`ui-sidebar/SidebarRoot.tsx` 未被改动，pinning 测试依赖的 panelList 锚点仍在。

有一处 peer 移动陷阱在版本闸门之外：`packages/agent-team/tests/shipping.spec.ts` 五处钉住区间字面量，而 `check:versions` 不读它，因此移动树上第一次 `npm test` 正好红在这里，尽管各版本位点早已一致。peer 移动必须在同一提交内更新该 spec。

认证树上的证据：`npm run typecheck`（508 个 Harness mapping）、`npm test`（778 通过、1 跳过）、`npm run lint`、`npm run build`、`npm pack --dry-run`（260 文件）、`git diff --check`、`npm run test:browser`（5 条 journey）。

§3.5 解析出单一 DSH 世代：278 份 `@deepseek-ai/dsh-*` 拷贝全部是 `0.2.0-rc.1`，bundle 运行时加载的任何东西背后都没有第二套。

落后的那一条声明区间已收口。`@wowyuarm/dsh-context-continuity@0.1.6` 把七个 `@deepseek-ai/dsh-*` peers 声明为 `>=0.2.0-rc.1 <0.2.1`，本 bundle 要求 `^0.1.6`，因此解析本 manifest 的树只装一套 DSH 世代。

`0.1.5` 仍声明 `>=0.1.7-rc.1 <0.1.8`：npm 为满足这个无法满足的声明 peer，在 bundle 下嵌套安装了 `@deepseek-ai/dsh-session-projection@0.1.7-rc.2`（120 KB）并打印 `ERESOLVE overriding peer dependency`，安装仍以 0 退出。

没有任何东西加载这份拷贝：引擎对该包只有一处 type-only import，本 bundle 从不指名它，且引擎是库而非 profile bundle，其 peers 不会进入 `evaluatePluginCompatibility`。

依赖下界随引擎一起前移，锁文件里仍钉着 `0.1.5` 的树无法让旧声明继续生效。引擎自己的区间现在接纳 `0.2.0` 线，因此在 `0.2.0-rc.1` profile 根部安装它不再撞上排除该宿主的区间。引擎这次移动与本线同一窗口出门，因为命名 `0.2.0-rc.1` 的引擎会在仍停在 `0.1.7-rc.2` 的树里放进一份该世代的拷贝。

### DSH 0.2.0-rc.2

DSH `0.2.0-rc.2` 在同一 peer 区间上认证通过，manifest 无改动。候选落在 `>=0.2.0-rc.1 <0.2.1` 之内，因此按 §4 记录基线而不移动 peer，所有版本位仍指向该区间下界。

tag `639ed01`（2026-09-29）在 `dsh-v0.2.0-rc.1` 之后 187 个提交。认证时 npm `next` 已指向它，而 `latest` 仍停在 `0.1.7-rc.2`，所以这一轮不构成发布阻塞。

本 bundle 引入的符号没有被删除或改名。peer 包内共 86 个文件变化，其中 45 个是 `package.json`：9 个 peer 真动了源码，另外 35 个只改 manifest。

动源码的 9 个集中在 bundle 组合进去的随包 Client 界面——`ui-primitives` 9、`ui-conversation` 3、`ui-settings-general` 3、`ui-workspace` 2、`ui-sidebar`、`ui-renderer`、`api-remotes`——外加 `tool-bash` 与 `tool-pwsh` 各一个文件。

两处最大的 Client 改动都是只增不改：`ui-primitives` 在原有导出之上新增 `MenuGroup` 与 `observeStickyMenuGroups`，`api-remotes` 的 Client 入口新增一处 `@deepseek-ai/dsh-user-questions/remote` import。

不重新触发 §3.6：`session-format-catalog`、`session-persistence`、`session-telemetry` 与 `agent-preset-registry` 只改了 manifest，`agent-preset` 唯一的非 manifest 变化是一份随包 skill 参考文档。

`ui-sidebar/SidebarRoot.tsx` 被改动——非 darwin 平台的新会话按钮去掉了 `Tooltip` 包装——但 bundle 钉住测试所依赖的 `panelList` 锚点仍在第 280 行。

认证树上的证据：`npm run typecheck`（509 个 Harness mapping）、`npm test`（776 通过、1 跳过）、`npm run lint`、`npm run build`、`npm pack --dry-run`（263 文件）、`check:artifact`、`git diff --check`、`npm run test:browser`（5 条 journey）。

§3.5 解析出单一 DSH 世代：278 份 `@deepseek-ai/dsh-*` 拷贝全部是 `0.2.0-rc.2`，没有嵌套拷贝，也没有 peer 冲突告警。

已发布的 `0.2.0` bundle 装到候选上并从真实 profile 启动。278 份 DSH 拷贝都在候选版本，组合出 188 行，没有 skipped bundle。Client 模块以 654,554 字节送达。

已认证基线于 2026-09-29 在这个候选上向前推进——它发生在认证之后，而不是认证的一部分。运维方把 45 个 DSH peers 移到 `>=0.2.0-rc.2 <0.2.1`，CI harness tag 与 Hoplite tag 移到 `dsh-v0.2.0-rc.2`，各命名区间的措辞位点一并更新。

这次移动把声明线收窄到 `0.2.0-rc.2` 及以后。已发布的 `0.2.0` tarball 仍保留更宽的 `>=0.2.0-rc.1 <0.2.1` 声明，所以要等下一个版本才会拒绝仍停在 `0.2.0-rc.1` 的宿主。

### DSH 0.2.1-rc.2

DSH `0.2.1-rc.2` 在移动后的 peer 线上认证通过：`>=0.2.1-rc.2 <0.2.2`，随 Agent Team `0.2.4` 发布。该候选落在 `>=0.2.0-rc.2 <0.2.1` 之外，因此这一轮是**整体移动 43 个 DSH peers**，而不是原地记录基线。

Tag `687f282e`（2026-10-17）位于 `dsh-v0.2.0-rc.2` 之后 1,925 个提交。认证时 npm `next` 已指向它，而 `latest` 仍停在 `0.2.0-rc.2`，所以这一轮不是发布阻塞级。

本 bundle 导入的符号没有被删除或改名。它组合进去的 shipped Client 面都是增量变化：`ui-primitives`、`ui-conversation`、`ui-sidebar`、`ui-renderer`、`api-remotes` 新增了导出与 hook，本 bundle 钉住 `ui-sidebar` 的 `panelList` 锚点仍然存在。

§3.6 未因格式变化重新触发：`session-format-catalog` 只改了自己的 manifest，`session-persistence` 给快照类型加了一个可选的 `formatStatus` 字段。两者都是增量，没有已发布产物被拒。

引擎在这次发布中保持自己的声明不变。`@contexera/dsh-context-continuity@0.4.1` 把 9 个 DSH peers 声明为 `>=0.2.0-rc.1 <0.2.1`，不含 0.2.1 宿主；引擎的区间按它自己的节奏移动，而 peer 不匹配是安装期警告，既不拦安装也不拦启动。

认证树上的证据：`npm run typecheck`（514 个 Harness 映射）、`npm test`（1135 通过、1 跳过）、`npm run lint`、`npm run build`、`npm pack --dry-run`（288 文件）、`check:artifact`（49 个运行时相对导入全部解析）、`npm run test:browser`（6 条旅程）。

发布提交上的 CI 双 lane 全绿；`check:public-baseline` 在本次发布更新置顶讨论正文之前是红的，这是设计如此，改动作发生在发布时刻。

### DSH 0.2.1-rc.3

DSH `0.2.1-rc.3` 在同一 peer 区间上认证通过，manifest 无改动，随 Agent Team `0.2.5` 发布。候选版本落在 `>=0.2.1-rc.2 <0.2.2` 之内，因此按 §4 记录基线而不移动 peer，所有版本位仍指向该区间下界。认证时 npm `next` 已指向它，而 `latest` 仍停在 `0.2.1-rc.2`，所以声明线继续接纳默认安装真正会解析到的那个宿主。

Tag `1f81c047`（2026-10-23）相对 `dsh-v0.2.1-rc.2` 改动 640 个文件。本 bundle 导入的符号没有被删除或改名。

它组合进去的三个 Client slot 契约——`ui-conversation`、`ui-sidebar`、`ui-sidebar-right`——都是增量变化。各自新增一个 More 菜单列表以及若干可选 owner props 字段，而本 bundle 注入的 `sidebar.panellist` 槽位签名不变。

新增的列表是 `sidebar.panellist.actions`、`conversation.session.header.views.actions`、`sidebar.right.tab.guide.actions`。`SidebarRootInjected` 新增 `setPinned`、`trackEntryClick`、`entryPins`，那是 sidebar 自己的宿主侧接口，本 bundle 不实现它。

有一处测试需要跟上新形状，而不是 bundle 本身：面板导轨的旅程把 Team 的启动器钉在列表最后一行，而已发布版本现在可能在自己注册的面板之后再追加启动器。断言改为把 Team 钉在列表的同一节距上、且落在其中一行，而不再要求它终结该列表，因此在 `0.2.1-rc.2` 与候选版本上都通过。

§3.6 未因格式变化重新触发：没有已发布产物被拒，Team ledger 自己的 domain 版本仍为 1。

认证树上的证据：`npm run typecheck`（517 个 Harness 映射）、`npm test`（1164 通过、1 跳过）、`npm run lint`（3 warning、0 error）、`npm run build`、`npm pack --dry-run`（306 文件）、`check:artifact`（53 个运行时相对导入全部解析）、`npm run test:browser`（6 条旅程）。

浏览器旅程与整套测试也在日常 `0.2.1-rc.2` 检出上重跑过，同样 6 条旅程全绿，因为上面的断言要发到仍解析上一版宿主的那条线上。

### DSH 0.2.1-rc.5

DSH `0.2.1-rc.5` 在同一 peer 区间上认证通过，manifest 无改动，随 Agent Team `0.2.6` 发布。候选版本落在 `>=0.2.1-rc.2 <0.2.2` 之内，因此按 §4 记录基线而不移动 peer，所有版本位仍指向该区间下界。

认证时 npm `latest` 与 `next` 都指向它，所以声明线继续接纳默认安装真正会解析到的那个宿主。

Tag `b830ec950f`（2026-10-29）相对 `dsh-v0.2.1-rc.2` 改动 667 个文件。本 bundle 导入的符号没有被删除或改名，生成的 facade 吸收了一个上游新包 `dsh-client-ui-entry-customization`，本 bundle 不导入它。

Typert 产物无变化。§3.6 未因格式变化重新触发：`packages/session` 下改动的文件全是 manifest 的版本行，没有已发布产物被拒。

认证树上的证据：`npm run typecheck`（517 个 Harness 映射）、`npm test`（1554 通过、1 跳过）、`npm run lint`（99 warning、0 error）、`npm run build`、`npm pack --dry-run`（358 文件）、`check:artifact`（65 个运行时相对导入全部解析）、`git diff --check`、`npm run test:browser`（10 条旅程）。

### DSH 0.2.2-rc.1

DSH `0.2.2-rc.1` 在移动后的 peer 线 `>=0.2.2-rc.1 <0.2.3` 上认证通过，随 Agent Team `0.2.7` 发布。候选版本落在 `>=0.2.1-rc.2 <0.2.2` 之外，因此按 §4 移动 peer 而不是就地记录基线。

认证时 npm `next` 指向候选，`latest` 仍指向 `0.2.1-rc.5`，所以声明线继续接纳默认安装真正会解析到的那个宿主。

Tag `66491b05e3`（2026-11-04）相对 `dsh-v0.2.1-rc.2` 改动 8,278 个文件。推动本轮的是四处上游契约变化：设置导航图标有了官方 `settings.section.icon` 槽位、窄屏侧栏变成 drawer、outline 按钮变体把描边改成读 `--dsh-button-outline-color` 的 inset shadow、侧栏 paint inset 从 12px 收到 8px。

§3.6 以零新增拒绝收尾：767 个已存会话被重新打开，755 通过、12 拒绝，而等价对照线拒绝 47 条；多接受的每一条都是 `subagent/descriptor version 2` 工件。§3.5 的扁平安装解析到 322 个 `0.2.2-rc.1` 包、零个更早版本。

认证树上的证据：`npm run typecheck`、`npm test`（2022 通过、1 跳过）、`npm run lint`（102 warning、0 error）、`npm run build`、`npm pack --dry-run`（409 文件）、`check:artifact`（108 个运行时相对导入全部解析）、`git diff --check`、`npm run test:browser`（13 条旅程）。

### DSH 0.2.2-rc.2

DSH `0.2.2-rc.2` 在移动后的 peer 线 `>=0.2.2-rc.2 <0.2.3` 上认证通过，随 Agent Team `0.2.8` 发布。

候选版本落在上一条 `>=0.2.2-rc.1 <0.2.3` 之内，按 §4 本该就地记录基线——但那条区间已经不再描述现实：宿主从 `SubagentActivationSpec` 里删掉了嵌套的 `request` 对象，而唯一把 `{ parent, prompt, cwd }` 放在它下面的调用点，在旧宿主线上根本跑不起来。

因此 peer 移到候选版本，发布等 npm 跟上。

tag `ddac96760b`（2026-11-11）相对 `dsh-v0.2.2-rc.1` 改了 4,645 个文件、1,568 笔提交。触及本 bundle 的只有三处：

- 激活形状摊平：`worker-service.ts` 把 `parent`、`prompt`、`cwd` 提到顶层，bundle 内没有第二处读旧形状。
- 宿主把 `zod` 精确钉在 `4.6.6`，而 Typert 生成会把本 bundle 的包放进那个工作区做类型分析，caret 会解析出第二份拷贝、把 `ZodType` 劈成两个互不兼容的声明。本 bundle 的依赖改为同一个精确钉，生成的 Typert 产物零 diff。
- 官方 Team 从 `dsh-experimental-agent-team` 那一对改名为 `@deepseek-ai/dsh-agent-team` 与 `@deepseek-ai/dsh-tool-agent-team`，并由 base bundle 无条件挂载；§3.7 说明这对共存意味着什么。

仅夹具：官方包的新名字、`listChildren` → `listDescendants`、`list()` 移除。

证据：`npm run typecheck`（581 个 Harness 映射）、`npm test`（2651 通过、1 跳过）、`npm run lint`（109 warning、0 error）、`npm run build`、`npm pack --dry-run`（452 文件）、`check:artifact`（133 个运行时相对导入全部解析）、`git diff --check`、`npm run test:browser`（24 条旅程）。

认证当时 npm 上仍只有 `0.2.2-rc.1`（`latest` 与 `next` 都是），因此 §3 的安装、依赖图与已发布 bundle 检查，在候选版本出现在 registry 之后、本版本发布之前补做。

### DSH 0.2.2-rc.3

DSH `0.2.2-rc.3` 在同一条 peer 线上认证通过，manifest 不变。候选版本落在 `>=0.2.2-rc.2 <0.2.3` 之内，因此按 §4 就地记录基线、不移动 peer，所有版本点仍写区间的下界。

本轮不涉及 Team 发版：Agent Team `0.2.8` 已经声明这条区间，`next` dist-tag 指的就是它；按 §2.4，在 DSH 自己的 `latest` 还是 `0.2.2-rc.1` 期间我们的 `latest` 停在 `0.2.7`。

认证当时 npm `latest` 仍指向 `0.2.2-rc.1`、`next` 指向候选版本，其版本文档返回 200；`0.2.2-rc.2` 也已在 npm 上，所以下界指向的是一个装得上的宿主。随后把已发布的 `0.2.8` 从 registry 装进空目录：285 个包，其中 102 个 `@deepseek-ai/dsh-*` 全部落在 `0.2.2-rc.3`，没有旧线残留，也没有 peer 冲突。

tag `38a6a5c965`（2026-11-13）相对 `dsh-v0.2.2-rc.2` 改了 515 个文件、6 笔提交，本 bundle 消费的接口没有删除或改名：

- 新增实验包 `@deepseek-ai/dsh-deepseek-chat-import`，把 DeepSeek 官网对话导出导入成 Session。它进的是按需安装的 bundle 目录而不是 base bundle，本 bundle 既不 import 也不挂载它。
- Client 侧新增 `workspace.picker` Factory 及其 `workspace.picker.directoryFlow` 洞，以及包住 New-session 行的 `sidebar.session.action` HOC。本 bundle 组合的三处——`sidebar.workspaces` 及其声明的 children、`sidebar.panellist`、settings section 契约——签名不变。
- 其余是侧栏标记与样式、primitives 图标绘制、目录选择器 client 调整，以及导入功能读取的 session-log 导出路径。

官方 Team 包只改了 manifest 的版本行，§3.7 的结论不变。§3.6 未被重新触发：`packages/session` 与 `packages/llm` 下除 manifest 版本行外无改动，也没有任何已发布产物被拒绝。

Typert 产物零 diff；生成的 facades 多吸收一个本 bundle 不 import 的上游包：Harness 映射 584 条，此前 581 条。

证据（认证树）：`npm run typecheck`、`npm test`（2683 通过、1 跳过，208 文件）、`npm run lint`（108 warning、0 error）、`npm run build`、`npm pack --dry-run`（458 文件）、`check:artifact`（133 个运行时相对导入全部解析）、`git diff --check`、`npm run test:browser`（28 条旅程）。

本沙箱没有 `corepack`，lint 直接跑脚本钉住的 oxlint `1.76.0`，读数与脚本一致。

### DSH 0.2.2-rc.4

DSH `0.2.2-rc.4` 在同一条 peer 线上认证通过，manifest 不变。候选版本落在 `>=0.2.2-rc.2 <0.2.3` 之内，因此按 §4 就地记录基线、不移动 peer，所有版本点仍写区间的下界。

本轮不涉及 Team 发版：Agent Team `0.2.8` 已经声明这条区间，`next` dist-tag 指的就是它；按 §2.4，在 DSH 自己的 `latest` 还是 `0.2.2-rc.1` 期间我们的 `latest` 停在 `0.2.7`。

tag `3f321d32bf`（2026-11-17）相对 `dsh-v0.2.2-rc.3` 改了 395 个文件、8 笔提交，其中 380 个只是 manifest 的版本行——本 bundle 消费的接口基本没动：

- `LLM_FAILURE_CODES` 新增 `CONTENT_REFUSED`，取代适配器过去对 `refusal` 停止原因抛出的 `MALFORMED_RESPONSE`；`llm-deepseek` 现在会先把已计费的 usage 报出来再抛它。本 bundle 只把 `RATE_LIMIT`、`TRANSPORT`、`TIMEOUT` 与 429/503 归为可恢复，所以新码和旧码一样留在人工处理：内容拒绝绝不会被自动重试。
- 桌面端 LiveShare 的 tunnel worker 改为在宿主 Electron 的 Node 模式下启动，连同它的凭据时限与 tunnel worker 测试。
- 其余是这个拒绝码的新升级指南，以及随之新增的 V4 Session 快照 fixture。格式仍是 V4。

§3.6 未被重新触发：`packages/session` 下除 manifest 版本行外无改动，没有新增或改名任何消息来源类型，本 bundle 挂载的每一条 preset 行也未被触碰。

本 bundle 组合的 Client 面一个文件都没变，Typert 产物同样零 diff：生成的 facades 没有多吸收上游包，Harness 映射保持上一轮的 584 条。

证据（认证树 `59ac598`，对候选宿主）：`npm run typecheck`、`npm test`（2905 通过、1 跳过，222 文件）、`npm run lint`（74 warning、0 error）、`npm run build`、`npm pack --dry-run`（499 文件）。

另有 `check:artifact`（144 个运行时相对导入全部解析）、`git diff --check`、`npm run test:browser`（21 条旅程中 20 条通过）。

未通过的那条是 `team-inbox-and-recovery` 的收件箱徽标场景：在已认证的 `0.2.2-rc.2` 宿主上用同一棵树跑，失败完全相同——宿主报未读为零，侧栏仍保留 1。这是 `master` 上既有的 Client 投影缺陷，不是本轮引入的，也不是宿主不兼容；在修好之前它会挡住下一次 Team 发版，但不影响本条基线。

本沙箱没有 `corepack`，lint 直接跑脚本钉住的 oxlint `1.76.0`，读数与脚本一致。

§3.5 只解析出一代 DSH：空目录里从 registry 装已发布的 `0.2.8`，共 285 个包，其中 102 个 `@deepseek-ai/dsh-*` 全部落在 `0.2.2-rc.4`，没有旧线残留，也没有 peer 冲突。

### DSH 0.2.2-rc.5

DSH `0.2.2-rc.5` 在同一条 peer 线上认证通过，manifest 不变。候选版本落在 `>=0.2.2-rc.2 <0.2.3` 之内，因此按 §4 就地记录基线、不移动 peer，所有版本点仍写区间的下界。

本轮也不涉及 Team 发版：Agent Team `0.2.8` 已经声明这条区间，现在同时挂着 `latest` 与 `next`——DSH 自己的 `latest` 在 2026-11-19 到达本候选，这正是 §2.4 等待的搬移条件。

tag `9c2670d3bc`（2026-11-18）相对 `dsh-v0.2.2-rc.4` 有 5 笔提交、433 个改动文件。

其中 380 个只是 manifest 的版本行，真正带内容的是 53 个文件。50 个 peer 包中只有一个动了源码：

- `@deepseek-ai/dsh-tool-web` 把调用它的那次模型请求所属的路由（`exec.agent?.session.requestContext()?.provider`）传给 `ctx.web.search`，`WebSearchRequest` 新增可选字段 `llmProvider`。
- 未配置搜索提供方时，seam 在两条 DeepSeek 模型路由上优先用 Messages 搜索，其余路由用 Search API。本 bundle 挂载的 `tool-web` 行 config 仍是 `searchTimeoutMs`、schema 未变，本轮无需适配。
- 其余都在本 bundle 的 peers 或使用面之外：搜索提供方的客户端文案与设置卡片、`dsh-web` 侧的选择规则、`tool-cordis` 的一行目录，以及 base bundle 去掉写死的 `searchProvider: deepseek-search-api`。

§3.6 未被重新触发：session、格式迁移、持久化与 preset 各包除 manifest 外无改动，没有新增或改名任何消息来源类型，格式仍是 V4。§3.7 同样不变：两个官方 Team 包只改 manifest 版本行。

Typert 产物稳定——40 个生成物逐字节不变——生成的 facades 仍解析 584 条 Harness 映射。

证据（认证树 `c702d29`，对候选宿主）：`npm run typecheck`、`npm test`（2908 通过、1 跳过，223 文件）、`npm run lint`（74 warning、0 error）、`npm run build`、`npm pack --dry-run`（499 文件）。

另有 `check:artifact`（144 个运行时相对导入全部解析）、`git diff --check`、`npm run test:browser`（21 条旅程全部通过）。

rc.4 上未通过的收件箱徽标旅程在这里已通过：对应的客户端修复已随 `master` 合入，本轮没有遗留失败。

本沙箱没有 `corepack`，lint 直接跑脚本钉住的 oxlint `1.76.0`，读数与脚本一致。

§3.5 只解析出一代 DSH：空目录里已发布的 `0.2.8` 解析出 102 个 `@deepseek-ai/dsh-*`，全部落在 `0.2.2-rc.5`，没有旧线残留，也没有 peer 冲突。

### DSH 0.3.0-rc.1

2026-12-13 认证通过 [DSH 0.3.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.1)（`bb6cdc3826`）。

按 §4 原子移动：56 个 DSH peers 全部移到 `>=0.3.0-rc.1 <0.3.0-rc.2`，`engines.dsh`、CI harness tag 与 16 处版本位点一并更新。版本一致性检查通过。

已发布的 Team `0.2.9` 不能搭配这条线：空目录安装同时解析出 381 个新版与 102 个 `0.2.2-rc.5` 的 DSH 包，且候选版的 plugin 管理器按 `engines.dsh` 直接拒绝安装它。使用 DSH `0.2.2` 的用户留在 Team `0.2.9` 与 `0.2.2-rc.5` 宿主上。

本轮行为变化：新增 Member 工具 `team_switch_workspace`（只接受已加入的 Workspace，保持同一 Session，加入、收信、领任务都不自动切换）；Manager 不再提供目录切换能力；废弃的 `agent-tool-presentation` 入口随重复挂载一并移除，预设只加载原生注册器。

随新版能力删除的绕行实现：冷启动不再自行重放收件箱事件，改用 sessionData 只读副本和投影队列检查；发现两类可能丢失未处理输入的路径（中断后、超长历史换代）并修复，回归测试在修复前 3 失败、修复后 8/8。压缩计量改用组装产物的 `systemUpdates` 与冻结上下文，等长修改、移除、重试与最终请求一致；部分模型提供方失败时编辑器显示失败来源与重试，不再静默丢弃。

认证在从 Team `1c77205c` 重放的干净副本完成。证据：构建、Typert、四组类型检查、UI parity 审计（0 错误）、`check:artifact`（661 个文件，174 条运行时引用）；完整 `npm test` 含十六处版本声明一致，vitest 3222 通过、1 跳过；真实 Chrome 常规与深度各 21/21（108 与 208 张截图）。

§3.5 在空目录安装候选压缩包：56 个直接 peer 全部匹配，380 个 DSH 包均为 `0.3.0-rc.1`，Cordis `4.2.0` 与 React `19.3.1` 各一份，五个入口可导入。§3.6 用已发布 Team `0.2.9` 写出的两代 JSONL 与 SQLite 数据在候选版重开并导入，升级与回退双向通过。Native 与 PTC 两种模式各 126 项权限组合测试通过。

临时 profile 用 npm 安装物实际启动：创建 Member、模拟单个提供方失败后重试选择恢复的模型、重启后成员恢复、退出回到普通会话。认证时 npm `latest` 仍是 `0.2.2-rc.5`、`next` 指向候选，按 §2.4 新版 Team 先发布到 `next`。本机证据在仓库的 `artifacts/dsh-030-rc1/acceptance/`（Git 忽略）。

DSH 自己的 `latest` 在 2026-12-14 到达 `0.3.0-rc.1`，Agent Team `0.3.0` 同日切上 `latest`。

### DSH 0.3.0-rc.2

2026-12-14 认证通过 [DSH 0.3.0-rc.2](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.2)（`3c8592f541`，同日发布）。由于 `0.3.0` 声明的上界为 `<0.3.0-rc.2`，尽管候选版对本 bundle 消费的任何接口均无破坏性改动，仍落在了已声明区间之外。

本轮将 `engines.dsh` 与全部 56 个 `@deepseek-ai/dsh-*` peers 的上界原子放宽：`>=0.3.0-rc.1 <0.3.0-rc.2` 移至 `>=0.3.0-rc.1 <0.3.1`，恢复 `0.3.0` 系列区间约定，同时保持已认证基线下界为 `0.3.0-rc.1`。bundle 源码无需任何适配改动。

Tag `3c8592f541` 相对 `dsh-v0.3.0-rc.1`（`bb6cdc3826`）含 68 笔提交、4,112 个变更文件，主体为 Computer Use（CUA）能力、README 多语译文和版本号递增。所有 peer 包中 `zod` 维持 `4.6.6`，Node 维持 `^24.22.3 || >=26.13.1`。

本 bundle 消费面内仅四个包有非版本号源码改动：`dsh-app-boot` 新增 `migrateCuaBundle`，`agent-loop` 将已废弃 `agents` 配置放宽为警告，`ui-session-panel` 调整折叠预算，`llm-deepseek` 静默未变更列表日志。

Session 格式、message-source kind、preset schema、SQLite 存储与官方 Team 包均无破坏性变更，未重新触发 §3.6 历史迁移审计。

已发布包可用性（§3.6）：`0.3.0-rc.2` 的 `evaluatePluginCompatibility` 因 `engines.dsh` 止于 `<0.3.0-rc.2` 而拒绝已发布的 Team `0.3.0`；旧 manifest 在 `0.3.0-rc.2` 上跑真实 Chrome 时 `app-boot` 跳过加载插件。

认证时 npm `latest` 仍指向 `0.3.0-rc.1`、`next` 指向 `0.3.0-rc.2`，默认安装不受影响；是否发布补丁版由 Human 决定。

隔离工作树（基于 `96efcce`）对接干净 `dsh-v0.3.0-rc.2` 检出（455 条包链接、742 条路径映射）验证通过：Typert 产物逐字节一致，`npm run typecheck` 0 错误，`npm run build` 与 `check:artifact`（661 个条目、180 条运行时导入）通过。

其余自动与浏览器证据：`npm run lint`（oxlint `1.76.0`，0 错误、2 警告）、`npm test`（248 文件，3223 通过、1 跳过）、真实 Chrome `test:browser -- --deep`（21/21 通过、0 失败、208 张截图）。

§3.5 空目录安装候选打包产物（`>=0.3.0-rc.1 <0.3.1`）与 `@deepseek-ai/dsh@0.3.0-rc.2`：共 702 个包，378 个 `@deepseek-ai/dsh*` 包均为 `0.3.0-rc.2`（0 个 `0.3.0-rc.1`），56/56 直接 peer 匹配。

该安装中 Cordis `4.2.0` 与 React `19.3.1` 各一份，五个导出 ESM 入口均可导入，真实 `dsh@0.3.0-rc.2` 的 `plugin add` 与 `--dump-config` 组合通过。

### DSH 0.4.0-rc.1

2026-12-28 认证通过 [DSH 0.4.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1)（`a27af8b272`，npm `latest` 与 `next` 均已指向 `0.4.0-rc.1`）。

全部 55 个直接 `@deepseek-ai/dsh-*` peers 与 `engines.dsh` 原子移至 `>=0.4.0-rc.1 <0.4.1`，`@deepseek-ai/cordis` 升至 `^4.3.0`，`@deepseek-ai/dsh-storage-sqlite` 开发依赖移至 `0.4.0-rc.1`，`zod` 维持 `4.6.6` 精确锁。

适配的上游破坏性变更包括：Workspace 存储升至 v3 环境模型，移除 `Workspace.path` 与 `Workspace.status()`，改经 `workspaceRegistry.environments` 与 `environments.unavailable()` 解析主目录与多目录资源。

其余适配：Cordis 4.3.0 关联键改 `remote:*`；`MessageSourceMap` 迁至 `@deepseek-ai/dsh-llm/types`；`agent/request-error` 换为 `agent/request-finish`；移除 `SubagentCapabilities.outputSchema`；`typert/generator` 统一自 `src/index.ts` 导出。

压缩引擎同步适配 `BasicCompactionEngine` 新版 `SummarizationInput`、`minSummaryTokens`/省略重试与内建 `agent.model.current()` 回退（重试时显式固定已提交路由）。

借 `0.4.0-rc.1` 能力完成的简化：删除 `member-compaction.ts` 手动 `OutputClamp` / `memberOutputTokens` 裁剪（新版 `LlmService.stream()` 原生执行 `fitOutputCap`）。

同时从 `dsh.client.inject` 与 `peerDependencies` 移除未使用的 `@deepseek-ai/dsh-client-ui-input-trigger`（56 → 55），并加固冷重载时 Manager 返回目标对 `workspaces.list` 基线到达的竞态处理。

已发布包检查（§3.6）：`dsh@0.4.0-rc.1` 依据 `engines.dsh`（`>=0.3.0-rc.1 <0.3.1`）拒绝已发布的 `@contexera/dsh-agent-team@0.3.1`，因 npm `latest` 已切至 `0.4.0-rc.1`，本轮属于发版阻塞项。

历史升级检查（§3.6）：真实 `dsh@0.3.0-rc.1` + Team `0.3.1` 数据（Workspace v2、Project、Task、Member 初代与换代二代、Manager）在 `0.4.0-rc.1` + 候选 tarball 下无损升级，`workspace.json` 升为 v3，3 份旧 JSONL 零错误加载，新回合写入 `environment/change`。

直接用 `0.3.0-rc.1` 回开升级目录按预期 fail-closed 拒绝（`stored version 3 is not accepted by version 2`），而从升级前备份回退至 `0.3.0-rc.1` + `0.3.1` 完全恢复可用。

隔离 `dsh-v0.4.0-rc.1`（764 条路径映射）验证：Typert 逐字节一致、`typecheck` 0 错误、`build`、`check:artifact`（682 条目、184 运行时导入）、`verify-desktop-strip-boot.mjs`、`audit-ui-parity.mjs`（0 错误、0 警告）。

其余验证：`oxlint@1.76.0`（0 错误、2 警告）、完整 `npm test`（250 文件、3,289 通过、1 跳过）以及真实 Chrome `test:browser -- --deep`（9/9 车道、24/24 通过、238 张截图覆盖桌面与 390×844）。

§3.5 空目录安装解析出 381 个 `@deepseek-ai/dsh*` 包均为 `0.4.0-rc.1`（0 旧版），55/55 直接 peer 满足，Cordis `4.3.0` 与 React `19.3.1` 各一份，5 个导出入口可导入，`dsh plugin add` + `--dump-config` 零嵌套 DSH 包通过。
