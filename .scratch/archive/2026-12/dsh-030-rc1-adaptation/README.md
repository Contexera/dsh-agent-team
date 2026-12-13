# DSH 0.3.0-rc.1 适配

**状态**　2026-12-13 认证通过并归档。[正式认证记录](../../../../docs/dsh-release-compatibility.zh.md#dsh-030-rc1)以源码和测试为准；本目录保留产生结论的实验材料与过程证据。

**结果**　按 §4 原子移动：56 个 DSH peers 全部移到 `>=0.3.0-rc.1 <0.3.0-rc.2`，`engines.dsh`、CI harness tag 与 16 处版本声明一并更新。已发布的 Team `0.2.9` 与该宿主互不兼容，按预期被 plugin 管理器拒绝；0.2.2 用户留在 Team `0.2.9`。新版 Team 先发到 `next`，认证时 DSH `latest` 仍是 `0.2.2-rc.5`。

**产品决定**　新版 Team 只支持 DSH 0.3.0 系列。Member 可以主动切换到自己已加入的 Workspace，保留同一 Session；加入、收消息和领取任务都不触发切换。Manager 不提供目录切换工具，其他目录需求单独处理。

**随新版删除的绕行实现**　冷启动不再自行重放收件箱事件，改用 sessionData 只读副本与投影队列，修复中断和超长换代丢失未处理输入的两条路径（修复前 3 失败、修复后 8/8）；两个预设删除重复挂载的旧注册入口；压缩计量改用组装产物的 `systemUpdates` 与冻结上下文；模型目录直接呈现提供方失败与重试。

| 任务 | 结果 |
| --- | --- |
| [01 固定候选版本](issues/01-baseline.md) | 完成。原版无法生成 Host，补丁在全新副本复跑，四组类型检查均无错误。 |
| [02 工具权限](issues/02-tools.md) | 完成。Native 与 PTC 两种模式各 126 项权限组合通过，含授权清单、回合冻结、同名替换与零执行验证。 |
| [03 冷启动恢复](issues/03-session.md) | 完成。两代 JSONL 与 SQLite 数据升级、回退双向通过；计量只读副本不产生写入。 |
| [04 压缩预算](issues/04-budget.md) | 完成。首轮、等长修改、移除、普通与压缩后重试均与实际请求一致；阈值两侧及无输出上限路由通过。 |
| [05 模型目录](issues/05-models.md) | 完成。部分失败、全部失败与重试经真实控制器验证；新建与改选拒绝无效路由。 |
| [06 Web 与 React](issues/06-client.md) | 完成。组件 25/25，安装树只有一套 React 19.3.1 与 Cordis 4.2.0。 |
| [07 跨 Workspace 切换](issues/07-workspace.md) | 完成。A → B → A 读写、仓库指令、越权拒绝、重启恢复通过；旧版目录事件不继承。 |
| [08 集成与认证](issues/08-certification.md) | 完成。vitest 3222 通过、1 跳过；常规与深度 Chrome 各 21/21；空目录安装 380 个 DSH 包全部 `0.3.0-rc.1`；临时 profile 端到端创建、重试、重启恢复通过。 |

**验收证据**　命令与计数见[首轮](materials/rc-one.md)与[复查](materials/rc-review.md)；最终验收日志与截图在本机仓库的 `artifacts/dsh-030-rc1/acceptance/`（Git 忽略）。候选补丁 [rc-one](materials/prototypes/rc-one.patch) 与 [rc-review](materials/prototypes/rc-review.patch) 保留 provenance，不代表需要再次应用——结论已并入源码。

**退出**　结论进入[兼容流程文档](../../../../docs/dsh-release-compatibility.zh.md)与 CHANGELOG。发布到 npm 另行决定。
