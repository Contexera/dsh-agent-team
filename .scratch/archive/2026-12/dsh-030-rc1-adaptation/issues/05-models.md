# 05 — 统一模型目录读取

**What to deliver:** 成员编辑器、Manager 查询和写入共用目标版可用模型目录。
**Blocked by:** 01
**Status:** complete
**Required context:** [接续入口](../README.md)、[适配边界](../spec.md)的「模型目录」及Host 的 managerModelsForAgent、assertManagerModelRoute、types/manager-requests.ts、客户端入口和候选版模型控制器。下列接口按目标版本复核。
**Background:** [目录补丁](../materials/prototypes/model-catalog.patch)。
**Boundaries:** 覆盖控制器挂载、对应测试和目录调用。完整 Remote 联测归 08。

- [x] 用候选版控制器核对 Web 与 Manager 的可用模型，保证新建和改选都拒绝无效路由。
- [x] 验证部分提供方失败、整体失败和重试的展示与错误语义，不能吞掉错误。
- [x] 用 Manager 写入测试确认未改模型时保留路由，已处理请求重放不重复校验或写入。

**Evidence to return:** 真实目录与 Manager、编辑器用例的对照，附变更、命令、实测结果、未验范围和偏差。

**本轮记录**　[0.3.0-rc.1 验证结果与未验范围](../materials/rc-one.md)。

**第二轮复查**　[公开接口、前后对照和仍需验证的范围](../materials/rc-review.md)。
