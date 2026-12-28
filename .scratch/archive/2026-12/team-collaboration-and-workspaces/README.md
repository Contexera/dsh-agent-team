# Agent Team 回顾 · 工作区、协作与任务交接

**2026-12-28 · 已归档。** 工作区隔离与协作打磨合并收尾，旧工作项不再单独验收。归档时改动留在本地，未提交、未发布，正式账本未升级。

这轮把三件事接在了一起。切换工作区时知道正在处理哪里的事，回到一条请求时看得出谁接了、结果如何，队友离开时知道哪些任务需要自己接手。

- [看行为和理由](spec.md) · 工作区隔开什么，独立任务卡与关联任务怎样共存，谁来验收。
- [看当时的取舍](materials/decisions.md) · 哪些由用户明确，哪些由助手决定，试过或考虑过什么。
- [看真实协作和验收证据](validation/README.md) · 开发团队的 #8、两个历史反例、前后两版界面与键盘回归。
- [查全部 149 个文件](materials/files.md) · 每个文件在哪几轮变过，含普通 `git diff` 看不到的 10 个新文件。

## 从第一版到收尾

两轮工作共用 `master` 的工作树。相对 `98abfa02`，前期已有 49 个文件变化，两轮结束时累计 137 个，最后打磨后累计 149 个。

12 月 26 日的[工作区方案](materials/workspace-isolation-overhaul/spec.md)和[当时的核对表](materials/workspace-isolation-overhaul/status-2026-12-26.md)保留为历史。后来已有团队的概览改为先列待办，模板允许复用队友、修改分工与授权，成员退出时列出交回的任务。旧表里的待验收状态和规则 11 均对应当时的构建。

**升级注意**　规则 12 在 Host 启动时采用。正式使用前需备份共享账本，一起升级所有读取它的 Host。旧 Host 无法重开升级后的账本。

产品行为以源码和测试为准。正式说明已落在[领域模型](../../../../docs/domain-model.zh.md)、[工作区与会话](../../../../docs/architecture/workspace-session-storage.zh.md)、[账本与重放](../../../../docs/architecture/host-authority.zh.md)、[协作工具](../../../../docs/team-collaboration/tools.zh.md)、[导航与模板](../../../../docs/frontend-design/sidebar-browser.zh.md)、[任务交互](../../../../docs/frontend-design/thread-and-composer.zh.md)和[变更记录](../../../../CHANGELOG.md)。
