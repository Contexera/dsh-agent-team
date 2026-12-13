# 02 — 预设隔离与额外授权

**What to deliver:** 普通会话、Member 与 Manager 在两种 Host 工具模式下都只获得允许的能力。
**Blocked by:** 01
**Status:** complete
**Required context:** [接续入口](../README.md)、[适配边界](../spec.md)的「工具权限」及Team 的 member-tool-policy.ts、manager-tool-policy.ts、Host 的 validateMemberPreset 与 toolCatalogForClient、cordis.patch.yml 和候选版公开工具接口。下列接口按目标版本复核。
**Background:** [注册表实验](../materials/prototypes/registry.spec.ts)与[预查](../materials/alpha-review.md)第 1、4 项。
**Boundaries:** 覆盖工具测试环境与预设隔离。成员切换工作目录归 07。

- [x] 用真实预设跑 Native 和 PTC，验证普通会话无 Team 工具，两个预设互不串用，继承的外部工具默认不可执行。
- [x] 对比创建首个成员前后的可授权清单，确认不包含受保护的工具。
- [x] 在同一回合的两步之间增授或撤销额外许可，验证本回合名单不变，下一回合按新名单执行。
- [x] 同名重新注册的额外工具在旧步被拒，下一步在仍获授权且重新声明后可用。预设自带工具的同名替换仍被拒。
- [x] 验证模型声明与执行结果一致，拒绝调用时底层工具执行次数为零。
- [x] 测 Worker 指定目录和继承目录，确认未扩大目录权限。

**Evidence to return:** 两种模式下的清单、声明与执行记录，含 member-tool-policy 和 manager-session 的针对性结果，附变更、命令、实测结果、未验范围和偏差。

**本轮记录**　[0.3.0-rc.1 验证结果与未验范围](../materials/rc-one.md)。

**第二轮复查**　[公开接口、前后对照和仍需验证的范围](../materials/rc-review.md)。
