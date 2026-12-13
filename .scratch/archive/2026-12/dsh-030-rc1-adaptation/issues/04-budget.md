# 04 — 按实际请求校验压缩预算

**What to deliver:** 可解释首轮、提示变化和重试时压缩判断的计量方式。
**Blocked by:** 01
**Status:** complete
**Required context:** [接续入口](../README.md)、[适配边界](../spec.md)的「压缩预算」及Team 的 member-compaction.ts、member-compaction-engine.ts、member-compaction-budget.spec.ts 和候选版组装提示、发起请求的公开事件。下列接口按目标版本复核。
**Background:** [等长变更反例](../materials/prototypes/prompt.spec.ts)和[命令类型补丁](../materials/prototypes/command-id.patch)。
**Boundaries:** 先定位预算决策前可见的输入。若无法取得精确增量，先验证保守估算。无法说明误差对请求和压缩的影响时，保留反例供复查。

- [x] 用可记录请求的测试模型对照首轮、无变化、等长替换和移除，分清追加和替换，核对工具声明与待处理消息的计量。
- [x] 对比普通重试与压缩后重试，验证不重复计入已有内容，也不遗漏重建的系统消息。
- [x] 在预算阈值附近验证触发和不触发两侧，覆盖切换至无输出上限的模型及摘要预留。

**Evidence to return:** 按事件顺序列出可用输入、估算和最终请求，说明误差对压缩决策的影响，附变更、命令、实测结果、未验范围和偏差。

**本轮记录**　[0.3.0-rc.1 验证结果与未验范围](../materials/rc-one.md)。
