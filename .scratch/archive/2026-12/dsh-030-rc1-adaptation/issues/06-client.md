# 06 — Web 入口和 React 运行时

**What to deliver:** 在目标版的源码测试与客户端构建中使用正确的 UI 入口及同一套 React。
**Blocked by:** 01
**Status:** complete
**Required context:** [接续入口](../README.md)、[适配边界](../spec.md)的「Web 与交付」及scripts/sync-paths.mjs、scripts/audit-ui-parity.mjs、客户端入口、bench/runtime-assembly.tsx 与候选 UI 包 exports。下列接口按目标版本复核。
**Background:** [入口](../materials/prototypes/client-entries.patch)、[依赖](../materials/prototypes/react-deps.patch)、[引用](../materials/prototypes/react-refs.patch)三份补丁。
**Boundaries:** 只改入口解析、运行时依赖与受影响的组件和测试。真实浏览器组合验收归 08。

- [x] 分别检查 Node 源码测试、声明文件和浏览器入口。UI 检查能读到实际组件并能识别不存在的导出。
- [x] 验证引用初值、卸载清理、滚动和焦点恢复。检查侧栏测试装配满足目标版参数。
- [x] 核对 React 与类型版本，确认组件测试及构建没有加载第二套运行时。

**Evidence to return:** 解析路径和 UI 检查结果、针对性组件测试结果，附变更、命令、实测结果、未验范围和偏差。

**本轮记录**　[0.3.0-rc.1 验证结果与未验范围](../materials/rc-one.md)。

**第二轮复查**　[公开接口、前后对照和仍需验证的范围](../materials/rc-review.md)。
