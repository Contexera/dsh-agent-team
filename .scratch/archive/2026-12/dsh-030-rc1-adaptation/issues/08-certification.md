# 08 — 集成与兼容结论

**What to deliver:** 有实际证据的支持或暂缓结论及对应维护文档。
**Blocked by:** 01, 02, 03, 04, 05, 06, 07
**Status:** complete
**Required context:** [接续入口](../README.md)、[适配边界](../spec.md)的「Web 与交付」及[兼容流程](../../../../docs/dsh-release-compatibility.zh.md)第 2–5 节、[浏览器用例](../../../../docs/development/e2e-lanes.md)及本轮各项返回证据。下列接口按目标版本复核。
**Background:** [实验记录](../materials/alpha-rehearsal.md)的未验项。
**Boundaries:** 各项完成或明确取消后再做最终判定。存在未解决的必要条件时只能暂缓。不得发布或改日常 profile。

- [x] 从干净副本生成 Typert 并复跑确认稳定，验证真实 Remote、预设加载与 shipping.spec.ts 的 PatchResult。运行仓库要求的构建、类型、测试、lint 和打包检查。
- [x] 在独立安装目录验证发布包消费、直接依赖和 peer 范围，检查 DSH、Cordis、React 的实际解析和另一套 Team 实现的隔离。
- [x] 在临时 profile 跑目标浏览器用例、完整与 deep 组合。检查桌面和 390×844 的进入、保存、退出、普通会话恢复及键盘焦点。
- [x] 用备份副本核对升级和回退条件，分别检查 Team 账本与 DSH 会话库。包含旧版曾切换 Workspace 的成员，核对恢复后报告和实际使用的目录。
- [x] 将结论同步到中英文兼容记录。暂缓时列出首个阻断与重验条件，保留未通过或无法执行的检查清单。

**Evidence to return:** 固定提交、完整命令结果、安装依赖图、升级记录与浏览器证据位置，附变更、命令、实测结果、未验范围和偏差。

**本轮记录**　[0.3.0-rc.1 验证结果与未验范围](../materials/rc-one.md)。

**第二轮复查**　[公开接口、前后对照和仍需验证的范围](../materials/rc-review.md)。
