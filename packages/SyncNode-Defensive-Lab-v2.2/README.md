# SyncNode Defensive Lab v2.2 · Production Hardening

基于 R2 的本地防御实验室。R01—R10 只生成固定结构的合成观测。钱包和密钥库是本地模拟组件。M09 只评估合成隔离遥测，iOS 真机状态为 `NOT_TESTED`。

## Windows 本地运行

环境需要 Python 3.10+，核心实验只使用标准库。旧 B01 PDF 功能使用 `requirements.txt` 中的可选依赖。

```powershell
.\Run-Dashboard.ps1
# 可选：.\Run-Dashboard.ps1 -Python 'C:\path\to\python.exe'
```

浏览器打开 <http://127.0.0.1:8765/。选择> R01—R10 独立实验或全量回归，点「批准」，再点「运行已批准实验」。在「检测策略」中可以修改启用状态和告警动作。M01 可变更驻留阈值为 3 或 5 秒。修改策略会撤销尚未使用的审批，运行期间拒绝策略变更。选择历史版本可回滚配置，回滚创建新版本并撤销未使用的审批。

在另一个 PowerShell 窗口执行以下命令。

```powershell
.\Windows-Status.ps1
.\Windows-Status.ps1 -Action Stop
```

Windows 诊断检查本机 Dashboard HTTP 状态和最近实验结果。Docker 运行态检查独立执行。Dashboard 每秒读取一次后端状态，短实验可能在两次读取之间完成。只有服务端返回并校验通过的实验报告才可下载。

## 命令行与证据复核

```text
python -B -m unittest discover -s tests -v
python -B rbp.py --approve-and-run ALL
python -B rbp.py --approve-and-run R05
python -B rbp.py --verify evidence/v21/regression.json
python -B verify_evidence.py evidence/v21/regression.json
```

`--approve-and-run` 是本地调用者对所选范围的显式审批。每次运行生成独立 JSON，事件记录包含审批、策略快照、观测、检测、回归和监督结论。下载或复制带运行编号的证据后，可以直接把文件路径传给 `--verify`。每个检测结果引用本次运行的观测序号。新报告写入 evidence/v22。可用 verify_evidence.py 离线检查 REJECT 关联和证据链，并通过 --expected-sha256 比对从可信渠道取得的文件摘要。

Dashboard 和命令行共用证据目录内的 SQLite 运行状态。同一个目录一次只允许一个写进程。策略历史与已入队实验跨重启保留，未使用的审批在进程退出时失效。Dashboard 和命令行默认通过本机专用管道调用四个子进程。红队生成固定合成样本，蓝队接收观测和当次规则，紫队统计判定，白队核对审批和监督结论。进程各自限制管道操作。SQLite 及审批消费由控制器统一管理，工作进程不会接收数据库连接。工作进程仍使用同一操作系统账号，Dashboard 仍使用单一的本机操作员令牌。事件总线在控制器内维护发布顺序，跨队请求使用限长 JSON。管道断开或超时时会替换工作进程并重试一次。连续失败保留待恢复任务。交付错误写入证据日志。运行中的事件逐条提交到 SQLite。重启会沿用原运行编号、审批和策略，复用已经校验的完整观测及判定对，从首个未完成样本继续。未完成尝试保留为中断审计记录。如果报告已落盘，恢复时校验并复用该报告；若终结事件已入库，恢复时可据此重建报告。订阅者本身保留在进程内，恢复不会重发已复用的判定。Dashboard 的本地认证接口 GET /api/v22/journal/<run_id> 返回各尝试的状态和事件条数。

### 独立实验

- R01 / M01 · 无互动驻留计时与阈值
- R02 / M02 · 合成存储暴露
- R03 / M03 · 本地脚本夹具来源、CSP、完整性摘要
- R04 / M04 · 合成权限状态
- R05 / M05 · 内存钱包审批与模拟交易
- R06 / M06 · 合成输入标记的日志披露
- R07 / M07 · 模拟密钥库访问判定
- R08 / M08 · 虚构 Canary 标记
- R09 / M09 · 合成隔离边界状态
- R10 / M10 · 证据父记录的运行关联与摘要

默认每项提交一条对照样本和一条异常样本。紫队按实际决策计算 TP、TN、FP 和 FN。Dashboard 的 `BLOCK` 表示对合成观测的模拟策略动作。

## Docker 隔离验收

```text
docker compose -f compose.yaml config --quiet
python -B run_docker_acceptance.py
```

首次构建需要本地缓存或可用的 Python 基础镜像来源。默认镜像固定到 SHA-256 摘要。若 Docker Hub 访问受限，可将环境变量 `SYNCNODE_PYTHON_IMAGE` 设置为提供同一摘要的镜像引用。Windows 也可运行 `.\Run-Acceptance.ps1 -Python 'C:\path\to\python.exe'`。Compose 配置禁止构建步骤访问网络，运行容器使用无网络模式、只读根目录、非 root 用户、无 Linux capabilities 和受限的临时存储。验收工具创建独立名称的容器，启动前和退出后检查配置，并要求容器内测试及严格 Linux 探针成功。容器执行离线验收，Windows 本机 Dashboard 独立运行。证据见 `evidence/docker/`。若默认构建器下载受阻，可以先准备同一摘要对应的本地镜像，再设置 `SYNCNODE_PYTHON_IMAGE` 指向该镜像。兼容构建器的本机可使用 `DOCKER_BUILDKIT=0`，详见审查报告。

仓内 R2 和 v2.1 证据是历史记录。本次 v2.2 工作和验收范围见 [V22-GATES.md](V22-GATES.md)。

## Linux 容器账户隔离

```text
python -B run_isolation_acceptance.py
python -B release.py --check-reproducible
```

隔离验收创建并清理独立的 Compose 项目及其临时卷，记录保留在 `evidence/account-isolation/`。控制器 UID 为 24000，白、红、蓝、紫队分别为 24001–24004。各队通过 Unix socket 提供固定合成操作。目录和 socket 权限限制跨队访问，双方使用 SO_PEERCRED 核对对端 UID。控制器状态卷只挂载给控制器。初始化容器以最少的文件属主和目录配置权限运行一次后退出。

此配置用于 Linux 容器实验验收。Windows 原生 Dashboard 和命令行仍可运行同账号的子进程模式。可复现检查比较同一输入源码的两个临时归档，两份临时文件在检查结束后删除。重新采集的运行证据会包含新的时间和运行编号，发布归档要复现时需固定证据输入。
