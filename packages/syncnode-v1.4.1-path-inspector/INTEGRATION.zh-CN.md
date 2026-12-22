# v1.4.1 本地仓库集成记录

- 来源：`SyncNode-v1.4.1-Offline-Path-Inspector`（用户本机解压目录），原样复制到本目录。
- 原始 17 个文件与 `SHA256SUMS` 未修改；本地新增文件（不在 `SHA256SUMS` 内）：
  - `INTEGRATION.zh-CN.md`（本文件）
  - `scripts/Test-Inspector.ps1`（Windows 测试入口：先校验 SHA256SUMS，再运行 `tests/run.py`）
  - `evidence/local-windows-2026-12-21.txt`（本机实际运行记录）
- 已在根 `package.json` 的 `workspaces` 中排除本目录（与其他 SyncNode 实验包一致），不参与 Yarn 工作区。

## 运行

```powershell
powershell -ExecutionPolicy Bypass -File packages\syncnode-v1.4.1-path-inspector\scripts\Test-Inspector.ps1
```

需要完整 JDK（含 `javac`）与 Python 3。本机 `PATH` 上的 `java` 为 JRE 17（无 `javac`），`py` 启动器指向不存在的 `C:\Python312`，脚本会自动改用 `C:\Program Files\Java\jdk-*` 与 `C:\Program Files\Python3*`；也可用 `SYNCNODE_JDK_BIN` / `SYNCNODE_PYTHON_DIR` 指定。

## 本机验收结果（2026-12-21）

| 项目 | 结果 |
| --- | --- |
| SHA256SUMS | 17/17 PASS |
| Java/Python 一致性（JDK 22.0.2 + Python 3.10.11） | 26/26 PASS |
| 变异检查（临时允许 change=2） | 测试按预期失败 |
| Android APK 构建 / UI 实测 | 未执行 |
| 原模拟钱包集成 / 上游锁定 / 独立复核 | 未完成 |
| FINAL_RELEASE | BLOCKED（与 `ACCEPTANCE.json` 一致） |

范围不变：仅检查 BIP44 风格五级路径文本语法，不派生、不定位、不导出任何密钥或账户。
