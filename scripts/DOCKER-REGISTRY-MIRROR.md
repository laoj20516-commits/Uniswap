# Docker 镜像加速配置（解决拉取超时 context deadline exceeded）

当 `yarn dev` 全栈启动时，若 Docker 拉取镜像报错 **context deadline exceeded** 或 **failed to resolve reference**，多为直连 Docker Hub 超时；若错误里已是 `docker.m.daocloud.io` 但 **connectex / 连接超时**，说明当前镜像源在本机网络下不可达，可换一个镜像源或跳过拉取。

## 方案一：跳过拉取（本地已有全部镜像时）

若你本地已经拉过所需镜像（如 redis、ipfs、postgres、graph-node、nginx），可跳过拉取直接启动：

```bash
# Windows PowerShell
$env:SKIP_DOCKER_PULL=1; yarn dev

# 或 CMD
set SKIP_DOCKER_PULL=1 && yarn dev
```

脚本会只执行 `docker-compose up -d`，不再执行 `docker-compose pull`。缺的镜像仍会尝试拉取，若网络不通会报错。

## 方案二：配置镜像加速 / 换镜像源

### Windows（Docker Desktop）

1. 打开 **Docker Desktop**，右上角 **Settings**（设置）。
2. 左侧选择 **Docker Engine**。
3. 在 JSON 配置中加上 **registry-mirrors**（若已有其他配置，只加这一段即可）。若 DaoCloud 连接超时，可先只填 1ms 或中科大：

```json
{
  "registry-mirrors": [
    "https://docker.1ms.run",
    "https://docker.mirrors.ustc.edu.cn"
  ]
}
```

4. 点击 **Apply & Restart**，等待 Docker 重启。
5. 重新执行 `yarn dev`。

### 其他可用镜像源（可选）

- 1ms: `https://docker.1ms.run`
- 中科大: `https://docker.mirrors.ustc.edu.cn`
- DaoCloud: `https://docker.m.daocloud.io`
- 阿里云：需在 [容器镜像服务](https://cr.console.aliyun.com/cn-hangzhou/instances/mirrors) 获取个人加速地址，形如 `https://xxxx.mirror.aliyuncs.com`
- 腾讯云：需在云控制台获取加速地址

任选其一或多个填入 `registry-mirrors` 数组即可。若某个源连接超时，可删除该条或换顺序重试。

## Linux（daemon.json）

编辑 `/etc/docker/daemon.json`（无则新建），增加（若 DaoCloud 不可达可改用 1ms 或中科大）：

```json
{
  "registry-mirrors": [
    "https://docker.1ms.run",
    "https://docker.mirrors.ustc.edu.cn"
  ]
}
```

执行：

```bash
sudo systemctl daemon-reload
sudo systemctl restart docker
```

## 验证

终端执行：

```bash
docker info
```

在输出中查看 **Registry Mirrors**，应能看到刚配置的地址。
