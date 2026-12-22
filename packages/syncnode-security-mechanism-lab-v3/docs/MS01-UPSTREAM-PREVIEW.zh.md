# MS01 — v3.0-alpha.1 上游组件及技术预审

**状态：** `COMPLETE`（见 [MS01-STATUS-BASELINE.zh.md](./MS01-STATUS-BASELINE.zh.md)）  
**门禁文件：** [../gates/MS01-GATES.json](../gates/MS01-GATES.json)（10/10 PASS）  
**清单：** [../UPSTREAM-MANIFEST.json](../UPSTREAM-MANIFEST.json) · 候选原稿 [../upstream/UPSTREAM-CANDIDATES.json](../upstream/UPSTREAM-CANDIDATES.json)

## 范围（P01—P07）

1. 官方来源核验（U01—U12）  
2. 实际源码获取（本阶段才允许 clone / 下载）  
3. Commit / 版本固定  
4. SHA-256 树摘要  
5. 许可证审查  
6. 供应链 / 依赖检查  
7. 平台兼容性与独立构建可行性  
8. 上游原生测试**计划**（执行可跨入 MS02 边界，但计划必须在 MS01 白队预审前就绪）  
9. 白队独立预审（MS01-G10）

## 明确不做（MS01）

- 不集成六层运行时  
- 不宣称 V01—V18 / INV / G01—G24 通过  
- 不访问真实钱包、不广播  
- 不用 Docker 结果宣称 iOS / XNU 完整验证  
- 不扩充设计编号  

## 源码集成原则

真实上游实现、独立适配器、固定版本、可重复构建；**禁止**用模拟算法冒充真实组件。
