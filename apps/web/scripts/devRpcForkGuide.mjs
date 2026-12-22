#!/usr/bin/env node
/**
 * 打印「本地开发联调」推荐路径：Anvil fork（或 Hardhat fork），无需自建全节点。
 * 用法：yarn workspace @uniswap/interface dev:rpc:fork-guide
 *       或仓库根：yarn dev:rpc:fork-guide
 */

const lines = [
  '',
  '=== 本地开发联调：推荐 Anvil / Hardhat fork（不必全节点）===',
  '',
  '【做什么】',
  '  在本机起一个「从远程主网/Base 拉状态」的临时链，池子/余额与主网一致，适合 Swap/联调。',
  '  与「全节点同步整条链」无关；也不同于「纯空链」anvil --chain-id 1（无真实主网状态）。',
  '',
  '【本仓库 · 主网 fork（Foundry Anvil）】',
  '  1) 在仓库根 .env.defaults 配置分叉上游（任选其一即可）：',
  '       ANVIL_FORK_URL=<https 主网 RPC>',
  '     或配置 REACT_APP_QUICKNODE_ENDPOINT_NAME + TOKEN（Anvil 分叉优先走 QuickNode）',
  '     或 ETH_RPC_URL / MAINNET_RPC_URL（无 QuickNode 时的回退；见 run-anvil-fork.mjs）',
  '  2) 终端执行：',
  '       yarn workspace @uniswap/interface anvil:mainnet',
  '     Base：yarn workspace @uniswap/interface anvil:base',
  '  3) 保持 REACT_APP_LOCAL_ANVIL_FORK=true，且 REACT_APP_LOCAL_ANVIL_RPC_1=http://127.0.0.1:8545',
  '     （Base 分叉默认 8546，对应 REACT_APP_LOCAL_ANVIL_RPC_8453）',
  '  4) 另开终端：yarn web start + yarn dev（后端），前端连钱包选主网/Base 即可打到 fork。',
  '     连上 MetaMask/Coinbase 等外部地址后，前端会自动 POST /api/local/anvil/fund 在 fork 上注资（',
  '     anvil_setBalance，与 Playwright testWallet 同路径），Portfolio 通过 eth_getBalance 显示 ETH。',
  '     也可手动：yarn workspace @uniswap/interface prepare:anvil:wallets 或设 ANVIL_EXTRA_FUNDED_ADDRESSES。',
  '  【Passkey 本地 stub】CreateWallet 必须新建 passkey（webauthn.create）；选已有凭据会 400。',
  '     清 chrome://settings/passkeys 里 localhost 条目，用 http://localhost:3000 注册。',
  '  【Coinbase popup blocked】允许弹窗，或换 MetaMask / injected / Anvil mock 连接器。',
  '  【一键栈】仓库根：yarn anvil:stack:rpc 或 yarn anvil:stack:rpc:mainnet → 主网 fork 8545 + rpc-stub 4001；',
  '           yarn anvil:stack:rpc:base → Base 8546 + 4001（此时 chain 1 仍指向 8545，无 Anvil 时会走公网易 502）。',
  '',
  '【固定区块 / 可复现】',
  '  yarn workspace @uniswap/interface anvil:mainnet:pinned',
  '  或设 ANVIL_FORK_BLOCK_NUMBER；详见 apps/web/scripts/run-anvil-fork.mjs 头注释。',
  '',
  '【纯本地空链（不测主网状态，只测 gas/合约）】',
  '  yarn workspace @uniswap/interface anvil:local:mainnet',
  '  可选 ANVIL_EXTRA_FUNDED_ADDRESSES 给 MetaMask 地址预充 ETH（见 run-anvil-local-mainnet.mjs）。',
  '',
  '【Hardhat】',
  '  若团队用 Hardhat：npx hardhat node --fork <RPC_URL>（或 hardhat.config 里 networks.hardhat.forking），',
  '  再把 REACT_APP_LOCAL_ANVIL_RPC_* 指到 Hardhat 监听的端口即可，原理与 Anvil fork 相同。',
  '',
  '【文档 / 工具】',
  '  apps/web/scripts/run-anvil-fork.mjs',
  '  apps/web/scripts/probeChainlistRpcs.mjs  — 探测本地 chainlist.org/rpcs.json 可用公共 RPC',
  '  yarn workspace @uniswap/interface probe:chainlist-rpcs -- --chainId 1 --write-env',
  '  apps/web/src/test-utils/jestChainEnvironment.ts（Jest / 分叉说明）',
  '',
]

console.log(lines.join('\n'))
