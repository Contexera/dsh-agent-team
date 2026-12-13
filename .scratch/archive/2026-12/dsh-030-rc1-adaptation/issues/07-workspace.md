# 07 — 同一成员跨 Workspace 切换工作目录

**What to deliver:** Member 通过 Team 工具主动切换到已加入的 Workspace，Host 核验资格并切换同一会话的工作目录。
**Blocked by:** 02
**Status:** complete
**Required context:** [接续入口](../README.md)、[适配边界](../spec.md)的「跨 Workspace 工作目录」和「工具权限」、[协作模型](../../../../docs/team-collaboration/model-and-time.zh.md)的 Workspace 参与规则、[成员工作区提示](../../../../packages/agent-team/src/member-context.ts)及目标 RC 的公开工作目录接口。
**Background:** [alpha 目录契约](https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/docs/subsystems/working-directory.zh.md)和[首次预查](../materials/alpha-review.md)第 4 项。旧文档中的工具名按目标版本复核。
**Boundaries:** 只处理 Member 主动切换。沿用现有参与和写入权限。不得自动跟随消息或任务切换，不为 Manager 或普通会话新增此工具，不附带工作树管理能力。

- [x] 同一成员在 A 创建，加入 B 后仍在 A。收到 B 的消息或领取 B 的任务时，工作目录保持不变。
- [x] 用两个带不同仓库指令和同名文件的临时目录验证 A → B → A。每次切换后核对 Host 读回值、相对路径读取、下一次请求的指令与技能、实际写入范围。会话和创建 Workspace 保持不变。
- [x] 选择未加入的 Workspace、在调用前退出目标 Workspace、伪造目录或目标目录缺失时，验证请求失败且未切入目标。切换不改变 Team 权限。
- [x] 在普通会话和 Manager 中验证成员切换工具不可用。成员的工具清单、提示和帮助指向同一实际能力。
- [x] 恢复新旧两种会话，核对报告目录和文件实际访问位置一致。旧版目录事件失效时不声称仍在先前目录。

**Evidence to return:** 两个 Workspace 的切换和拒绝记录、重启前后真实目录、变更、检查命令与结果、未验范围及偏差。

**本轮记录**　[0.3.0-rc.1 验证结果与未验范围](../materials/rc-one.md)。
