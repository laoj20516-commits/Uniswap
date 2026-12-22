# R2 防御实验修订版

- 原始工程完整保留；Dockerfile 补入遗漏的 b01_monitors.py。
- 本轮执行 Python unittest，结果见 evidence/recheck/r2-tests.txt。
- evidence/recheck/runtime.json 为此前严格运行检查，未通过；不是本轮重新执行结果。
- Docker、Windows、iOS 真机未验收，不能标记生产就绪。
- 仅合成数据与模拟钱包；M09 尚未实测，部分监控仍为预设输出。
- 未包含真实钱包凭据采集、提权或沙盒突破功能。
