const path = require('path')

require('@nomiclabs/hardhat-ethers')
require('./scripts/load-monorepo-env.cjs')()

// Fork RPC 磁盘缓存由 Hardhat/EDR 写入 `cache/hardhat-network-fork/`（其下常有 `rpc_cache/<节点主机名>/<chainId>/*.json`）。
// `rpc_cache/tmp` 可能长期为空：仅作短暂写入/占位，与「日志」无关；生产 Routing API 不用 Hardhat fork，无对应目录。
module.exports = {
  paths: {
    cache: path.join(__dirname, 'cache'),
    artifacts: path.join(__dirname, 'artifacts'),
  },
  defaultNetwork: 'hardhat',
  networks: {
    hardhat: {
      accounts: {
        count: 50,
        balance: '1000000000000000000000',
      },
      chainId: 1,
      forking: {
        enabled: true,
        url: `${process.env.ARCHIVE_NODE_RPC}`,
      },
    },
  },
}
