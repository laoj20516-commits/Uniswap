# SyncNode Defensive Lab v2.1 · RBP Full Integrated

基于 R2 的本地防御实验室。R01—R10 只生成固定结构的合成观测。钱包和密钥库是本地模拟组件。M09 只评估合成隔离遥测，iOS 真机状态为 `NOT_TESTED`。

## Windows 本地运行

环境需要 Python 3.10+，核心实验只使用标准库。旧 B01 PDF 功能使用 `requirements.txt` 中的可选依赖。

```powershell
.\Run-Dashboard.ps1
# 可选：.\Run-Dashboard.ps1 -Python 'C:\path\to\python.exe'
```

浏览器打开 <http://127.0.0.1:8765/。选择> R01—R10 独立实验或全量回归，点「批准」，再点「运行已批准实验」。在「检测策略」中可以修改启用状态和告警动作。M01 可变更驻留阈值为 3 或 5 秒。修改策略会撤销尚未使用的审批，运行期间拒绝策略变更。

在另一个 PowerShell 窗口执行以下命令。

```powershell
.\Windows-Status.ps1
.\Windows-Status.ps1 -Action Stop
```

Windows 诊断检查本机 Dashboard HTTP 状态和最近实验结果。Docker 运行态检查独立执行。Dashboard 每秒读取一次后端状态，短实验可能在两次读取之间完成。只有服务端返回并校验通过的实验报告才可下载。

## 命令行和发布

```text
python -B -m unittest discover -s tests -v
python -B rbp.py --approve-and-run ALL
python -B rbp.py --approve-and-run R05
python -B rbp.py --verify evidence/v21/regression.json
python -B release.py ../release
```

`--approve-and-run` 是本地调用者对所选范围的显式审批。每次运行生成独立 JSON，事件记录包含审批、策略快照、观测、检测、回归和监督结论。下载或复制带运行编号的证据后，可以直接把文件路径传给 `--verify`。每个检测结果引用本次运行的观测序号。证据使用 SHA-256 检查一致性，无数字签名和可信时间戳。

Dashboard 审批和活动策略保存在进程内，重启恢复默认策略。实验中使用的策略版本及完整规则随证据持久化。四队是同一运行进程内的职责分工，所使用的本地操作令牌由同一操作员持有。事件总线是进程内有序分发，订阅方收到独立副本，交付错误写入证据。数据无需外部队列。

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

原 R2 证据属于历史样本。发布 ZIP 收录 v2.1 本次回归证据和重新生成的测试日志。使用 ZIP 外同名 `.sha256` 和 ZIP 内 `SHA256SUMS.txt` 分别检查归档和文件。
