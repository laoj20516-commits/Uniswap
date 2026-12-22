# 回滚
在仓库外创建空目录，运行 git init 后，将 packages/syncnode-v2.4 中 post 清单列出的文件按相对路径复制到该目录，在此执行补丁。先核对 SOURCE-MANIFEST.json 的 post，若有后续修改，请先备份并逐项合并。
将 $patch 设为 SOURCE-DIFF.patch 的绝对路径。先运行 git -c core.autocrlf=false apply --check -R $patch，通过后运行 git -c core.autocrlf=false apply -R $patch。
核对 original 哈希后，将还原的文件复制回原工程，移除本次新增且未再修改的四个文件。重启原服务并刷新 PWA。交付目录 _local/before 保留原件，不进入 ZIP。实验导出的 LAB-REPORT.json 独立于源码补丁。
