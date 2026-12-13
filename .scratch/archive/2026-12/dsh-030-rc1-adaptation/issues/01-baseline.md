# 01 — 固定候选版本与复现环境

**What to deliver:** 一份可重建的 RC 基线及与上轮试验的差异。
**Blocked by:** None — no ticket blockers
**Status:** complete
**Required context:** [接续入口](../README.md)、[适配边界](../spec.md)的「版本与环境」及[兼容流程](../../../../docs/dsh-release-compatibility.zh.md)第 3.1–3.2 节和候选版发布说明。下列接口按目标版本复核。
**Background:** [复跑说明](../materials/alpha-rehearsal.md)的环境、命令和上次数据。
**Boundaries:** 等待实际 RC 的 tag 和同版 npm 包。只记录原版结果，补丁比较另放副本。

- [x] 记录 Team 提交、DSH tag 与提交、npm 版本、Node 和包管理器。说明与 rc.5、上次试跑版本的分支关系。
- [x] 在独立目录构建目标 Harness。核对 Team 的路径映射、包链接和实际加载版本。
- [x] 从未带生成物的 Team 副本运行 Typert、四组类型检查和 UI 检查。区分直接失败和生成中断引起的错误。
- [x] 逐项标记 02–07 在 RC 上仍能复现、已消失或有新变化的行为，更新接续入口。

**Evidence to return:** 候选版本对照和首个阻断位置，附变更、命令、实测结果、未验范围和偏差。

**本轮记录**　[0.3.0-rc.1 验证结果与未验范围](../materials/rc-one.md)。
