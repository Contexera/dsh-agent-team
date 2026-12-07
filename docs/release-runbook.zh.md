# 发布 Runbook

[English](release-runbook.md) | 中文

本页用于发布 `@contexera/dsh-agent-team`。先确认 [DSH 兼容性认证](dsh-release-compatibility.zh.md) 的结果，再按本页审核文案、核验证据并发布。认证决定支持哪条 DSH 版本线；本手册只说明如何把承载该决定的 Team 版本交付到 npm。

## 1. 谁决定什么

- **版本号与发布时机由维护者决定。** 发布不会从 CI、日程或攒下来的 diff 自动开始。修复走 patch，新能力走 minor；在 `0.x` 内，只承载兼容性的变更走 patch。
- **发布材料必须逐字过目后才能发。** 先写 `CHANGELOG` 条目与 GitHub Release 正文，把逐字稿贴进工作 Thread，得到明确同意才发。对方向的认可不等于对措辞的认可。
- **已发布的 `name@version` 永久有效。** npm 不会复用版本号，即使撤销发布也不会。元数据写错只能用新的 patch 修——绝不重新发布、不改写历史、不把 tag 移到已存在版本的身后。

## 2. 前置检查

1. **读懂变更集。** `git log --oneline v<上一个版本>..HEAD`，然后逐个读 feature commit 的 diff。commit message 会低估改动范围；只有 bundle 的用户能看见或调用的改动才算面向用户。
2. **起草材料**，然后送审（§4）——没有批准的文案就不发布。
3. **扫版本面。** `npm run check:versions` 会回读每一处重述已认证 DSH 基线的地方并拒绝分裂的基线：它以 `.github/workflows/ci.yml` 里的 harness tag 为准，要求其余每一处声明同一个版本，并要求每条 `@deepseek-ai/dsh-*` peer 范围的下界都能接纳它。
   - 这些位置的清单在 [`scripts/check-version-consistency.mjs`](../scripts/check-version-consistency.mjs)——不要手工维护第二份。
   - 这些位置只在该版本真正发布的同一轮里推进。
4. **扫正文里被本次发布证伪的句子。** 在维护文档里检索那些以「发布尚未发生」为前提的表述——`latest` 是 `<上一个版本>`、某项能力被描述为尚未发布、某个 peer 范围被描述为待定，或一条把更旧的 DSH 线与最后仍支持它的 bundle 版本配在一起的 warm-line pin。修正文档的当前状态声明确实属于发布提交的一部分；改写已发布的历史则不属于（§7）。
5. **确认工作树没有未提交的构建输入。** `prepack` 是 `npm run build`，而 `packages/*/lib/**` 在发布的 `files` 白名单内，所以未提交的 `src/` 改动会被打进 tarball。白名单之外的未跟踪文件（`scripts/`、`.scratch/`）不会被打包，也不阻塞发布。绝不要为了让工作树干净而 stash 或回退其他 Member 的工作——先弄清那是谁的。
6. **清楚 CI 会做什么、不会做什么。** 发布提交自身那一次运行必须在**全部三个 job**（`checks`、`linux`、`windows`）上都绿才打 tag（§5）。纯文档推送只跑 `checks` 并跳过 `linux`/`windows`，所以仍需 `git diff --check` 与远端读回。
7. **打开新构建前保护共享 Team ledger。** 用 SQLite online backup API，或在所有 Team profile 停止后备份 `$DSH_HOME/storages/agent_team.sqlite`；使用 WAL 的活数据库不能只复制主文件。保留备份及其 UTC 创建时间。在共用存储的所有 profile 上先安装新构建，再打开 Team。重放验证必须使用副本，不得操作真实 ledger。
8. **每次真实 ledger 变更都单独确认。** 截断、删除、修复或改写真实记录前，用 UTC 列出精确范围内每条记录的 `occurredAt`、sequence、kind 和 actor，与维护者核对数据归属并取得明确许可。备份不构成丢弃当前工作的许可。

## 3. 检查阶梯

按顺序执行。部分 preset 测试会读取构建产物，所以先构建再跑测试。有失败就暂停发布；修复后，从受这次修复影响的最早一步重跑。

| 命令 | 它拦下什么 |
| --- | --- |
| `npm run typecheck` | 针对已认证 harness checkout 的类型错误。 |
| `npm run build` | 构建错误；这也是发布时 `prepack` 会跑的东西。 |
| `npm test` | 生成 Typert，检查 facade、文档、E2E 用例说明、核心技能、包边界、版本、注释和 scratch 目录，再运行 Vitest。 |
| `npm run lint` | lint 错误。命令不带 `--deny-warnings`，所以警告不会让它失败。 |
| `npm run test:browser -- --deep` | 组合、Remote 挂载、slot 接管、完整跨表面回归或普通 DSH 恢复被破坏。使用已认证的 Harness checkout；这是本地发布检查，不由 CI 代跑。 |
| `npm pack --dry-run` | 本身不拦什么——记录文件数，并核对 npm 包的内容；产物校验见下一步。 |
| `npm run check:artifact` | 会以破损形态发布的产物：混入的 `.ts`/`.tsx`、缺失的 `cordis.patch.yml`，或目标不在 tarball 里的运行时相对导入。要在 `npm run build` **之后**跑。 |
| `npm run check:public-baseline` | 与 manifest 的已认证基线发生漂移的公开面（两个 README 与置顶的兼容性讨论）。它通过 `gh` 读取该讨论，因此操作者需要已认证的 `gh`；`--offline` 只供本地迭代，发布前不能代替。 |
| `git diff --check v<previous>..HEAD` | 发布改动集里任意位置的空白符损坏。裸 `git diff --check` 只看**未暂存**的改动，所以发布提交一旦落地它就静默通过——而梯子正是在那时跑的。 |

## 4. 发布材料

**`CHANGELOG.md`** 顶部新增 `## [X.Y.Z] - YYYY-MM-DD` 段，一条一个主题，措辞与 Release 正文英文部分一致。

实现者按下方 [Changelog 编写规则](#changelog-编写规则) 维护 `## [Unreleased]`；发版时它仍是完整性输入而非定稿。按主题归并进发布段后，**整段删掉已消费的 `## [Unreleased]`**，顶部只留一个空段——留下第二个会被读成重复发布（0.2.3 即此错）。

每条 bullet 陈述的是写下它那一刻的行为，同一窗口里后续的修复会让它变成假话。这个文件没有任何门禁，所以每条断言都要按 `HEAD` 的代码重新推导，不能相信写下它的那个提交。

### Changelog 编写规则

- 有用户可见变化时在同一改动里用英文更新 `CHANGELOG.md`，对照最新发版 tag 陈述最终行为，不按提交流水账记录。
- 写破坏性变更、升级提示或缺陷修复前，先对照最新发版 tag 核实旧行为确已发布；修正未发布功能时直接更新该条目为最终契约，不记录开发期中间修正。
- 收录存储/账本迁移、DSH 兼容或安装变化、可见 Web UI、Agent 工具/preset 契约、权限与安全边界、新能力、用户可见修复及显著性能优化；排除纯测试、内部重构、工程文档、CI、工具脚本与依赖维护。
- 顶部只保留一个常驻 `## [Unreleased]`，按 `**Upgrade note**`、`**Added**`、`**Improved**`、`**Fixed**`、`**Other**` 顺序分组，只列有条目的分组。
- 每条用一致的现在时或祈使语气简述一个用户可感知结果，破坏性或存储升级须写清迁移步骤；不写 PR/issue 号、源码路径、废弃方案及内部存储或运行时机制。

**GitHub Release 正文**两种语言都要有：中文在前、英文在后，顶部带语言切换器，新增功能 / 体验优化 / 问题修复 / 其他变更 四段在英文侧镜像。

- 开篇一句话点明上一个版本，结尾是安装块、兼容性一行与 Full Changelog 对比链接。
- 文风对齐 DeepSeek Harness 自己的 release notes：约八条、每条一句话，点出主题而不是它的各个子行为。
- 不要写指标、内部名词与文件名；陈述这个版本**是什么**，而不是它改了什么。
- GitHub 会重写裸 HTML 锚点 id，所以切换器的跳转从 0.1.7 起就没生效；切换器那一行仍是规定形状，等维护者决定。

**置顶的兼容性讨论**位于 `deepseek-ai/deepseek-harness`（discussion 4303），是一个没有同步路径的公开面——`check:public-baseline` 就是为此存在。

正文就地维护，不参与评论轮转：它承载定位、实际使用、安装块与认证基线，这几处要改就直接改正文——包括安装块里的钉版，没有任何门禁拿它跟 manifest 比对。

维护方式是在我们自己的两条评论上轮转：贴新的发布评论、把上一个版本折进版本历史评论、然后按 node id 删掉我们自己上一条发布评论——先贴、再核验、后删除。绝不编辑或删除别人的评论；该讨论除了我们这两条，本来就合理地带着外部评论与回复。

## 5. 发布

推送或发布**之前**先断言五条发布语义：

1. tag 恰好是 `v<package.json version>`——manifest 与 tag 之间不得漂移。
2. 预发布后缀与 GitHub Release 的 prerelease 标记一致；稳定版不得被标为 prerelease。
3. 发布时显式指定 dist-tag：预发布用自己的 tag；稳定版先按第 5 条确认是否能使用 `latest`，不能就用 `next`。不要依赖 npm 的默认 tag。
4. 把某个版本发成 `latest` 时绝不把 tag 往回移：当前 `latest` 必须 semver 上低于即将发布的版本。
5. 稳定版只有在它的声明区间接纳「DSH `latest` 解析到的那个版本」时才占用 `latest`（见 [§2.4](dsh-release-compatibility.zh.md)）。认证越过那个版本时，发到 `next`、`latest` 原地不动，等 DSH 自己的 `latest` 到了再移过去。

先核对 `origin` 是否为获准发布的仓库。只暂存本次发布的文件；若预检修订了兼容性或安装说明，也明确加入相应路径。提交后确认暂存内容已全部进入发布提交。

```sh
git add package.json CHANGELOG.md
git commit -m "chore: release X.Y.Z"
git push --dry-run origin master            # 栅栏：这里必须只列 master
git push origin master
```

等这一次运行在全部 CI job 上都绿（§2.6）之后再打 tag：

```sh
git tag vX.Y.Z
git push --dry-run origin vX.Y.Z            # 栅栏：这里必须只列这个 tag
git push origin vX.Y.Z
npm publish --tag <dist-tag> --access public
```

显式 refspec 与它们的 dry-run 栅栏是承重的，不是仪式。本地克隆可能带着改写前的备份分支与仅本地 tag，其提交是刻意不进远端的，而 `--all` / `--tags` 会把它们静默推上去。本仓库是公开的：推错的 ref 无法收回。如果 dry run 列出了任何非预期的 ref，停下来查清那是谁的。

先推 master 再打 tag 不花任何代价，却让 tag 的证据是诚实的：认证一个 tag 的那次运行，就是该 tag 所指提交自己的那次运行。只有当还没有任何东西引用这个 tag 时才允许重新指向它——没有 GitHub Release、没有 npm 版本、没有消费方。

## 6. 发布后核验

1. `npm view @contexera/dsh-agent-team dist-tags.<dist-tag>`——等于 §5 发布时所用的那个 tag 值 `X.Y.Z`。占用 `latest` 的发布同时会移动 packument 自身的 `version`；预发布停在自己的 tag 上，`latest` 留在原处。
2. GitHub Release 存在、带显式标题，两种语言段落都能渲染。
3. 置顶的兼容性讨论里能看到新的发布评论。
4. 稳定 profile 按**精确版本**安装：`dsh plugin --profile web add @contexera/dsh-agent-team@X.Y.Z`。直接 `update` 可能报「Already Up to date」，因为 lockfile 钉住了解析结果。不能让 profile 停留在「读更新的 ledger、跑更旧的 bundle」的状态——两个 profile 共用 `$DSH_HOME/storages/`。
5. 在**空目录里全新安装**，确认 bundle 是从 registry 加载的——不是从 checkout，也不是通过源码软链接。
6. §2 第 4 步修正过的正文，从 `raw.githubusercontent.com` 读回来仍然正确，而不只是在工作树里正确。
7. `npm run check:public-baseline` 针对已发布版本为绿。

刚发布后 registry 的读取会滞后：版本文档可能先于完整 packument 可用，于是 `npm view <name>` 可能短暂报旧版本，或对一个已经上线的包报 `E404`。绝不要为了「修」滞后而重新发布——轮询 packument，或用 tarball URL 安装来证明产物。

第二种「打印成功、注册表却空」是暂存发布：发布在等批准，命令已报版本，版本端点仍 404。重发同版本会被拒（`E409`），`npm stage list` 说空并不作数。到 npmjs.com 批准一次，或带 `--otp` 重发——这是流程里的一步，不是盲目重试。两者的分野：滞后会在持续轮询里自愈，暂存不会。

## 7. 绝不

- 绝不重新发布、撤销发布，或移动已被某个发布引用的 tag。`npm deprecate` 是唯一被认可的清理手段。
- 绝不改写已发布的发布材料——已经发布过的版本的 `CHANGELOG` 条目、Release 正文或发布评论。在下一个 patch 里向前修。唯一例外是几分钟内发现的 factual 错误，经维护者同意后更正。
- 绝不在认证通过之前放宽 `peerDependencies`；范围声明就是支持声明。
- 绝不从带有未提交构建输入的工作树发布。
- 绝不 `git push --all` 或 `git push --tags`。
- 绝不在共享工作树里 `git add -A`；只暂存自己的路径。
