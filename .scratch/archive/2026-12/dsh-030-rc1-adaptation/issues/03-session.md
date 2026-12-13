# 03 — 冷启动恢复与计量

**What to deliver:** 用目标版会话服务读取历史，保留成员恢复和换代行为。
**Blocked by:** 01
**Status:** complete
**Required context:** [接续入口](../README.md)、[适配边界](../spec.md)的「冷启动恢复」及Host 的 measureStoredContext、coldInboxOf、context-projection.ts、测试 helpers 和 scripts/session-trace.ts。下列接口按目标版本复核。
**Background:** [恢复实验](../materials/prototypes/cold-session.spec.ts)和[恢复补丁](../materials/prototypes/cold-session.patch)。
**Boundaries:** 负责共享会话测试环境及所需 Store、SessionData、投影与日志接口。只用临时数据。

- [x] 普通、继承和有投影的历史在冷启动和在线读取时得到一致的计量及继承边界。
- [x] 计量前后检查原日志、会话登记和检查点，确认没有新增写入或覆盖活会话。
- [x] 在 member-wake-swap 与 member-context-integration 覆盖待处理输入、已换代、缺失和损坏记录，验证无丢失或重复投递。

**Evidence to return:** 输入来源、恢复前后观测与测试结果，附变更、命令、实测结果、未验范围和偏差。

**本轮记录**　[0.3.0-rc.1 验证结果与未验范围](../materials/rc-one.md)。

**第二轮复查**　[公开接口、前后对照和仍需验证的范围](../materials/rc-review.md)。
