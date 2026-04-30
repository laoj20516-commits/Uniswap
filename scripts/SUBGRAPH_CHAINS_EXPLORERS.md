# 子图所用链与官方区块浏览器

子图（V2 / V3 / V4 / volume）里用到的链及其**官方区块浏览器**，用于查当前块高、核对 startBlock。

你本地 `apply-subgraph-sync-blocks.mjs` **只改写 mainnet 和 base**；下表列出所有在子图配置里出现的链，便于你统一查一遍真实块高。

---

## 主网 / 生产链（常用）

| 子图内名称 | 链说明 | 官方区块浏览器 | 备注 |
|------------|--------|----------------|------|
| **mainnet** / **ethereum** | 以太坊主网 | https://etherscan.io | 约 7200 块/天 |
| **base** | Base (Coinbase L2) | https://basescan.org | 约 43200 块/天 |
| **arbitrum-one** | Arbitrum One | https://arbiscan.io | |
| **optimism** | Optimism | https://optimistic.etherscan.io | |
| **matic** | Polygon | https://polygonscan.com | |
| **bsc** | BNB Smart Chain | https://bscscan.com | |
| **avalanche** | Avalanche C-Chain | https://snowtrace.io | |
| **celo** | Celo | https://celoscan.io | |
| **blast-mainnet** | Blast | https://blastscan.io | |
| **zora-mainnet** | Zora | https://explorer.zora.energy | 或 zora.etherscan.io |
| **zksync-era** | zkSync Era | https://explorer.zksync.io | 仅 V3 有 |
| **worldchain-mainnet** | World Chain | https://worldscan.org | |
| **unichain** | Unichain | https://unichain.blockscout.com | 或 blockscout 类 |
| **soneium-mainnet** | Soneium | https://soneium.blockscout.com | |
| **monad** | Monad | https://monadscan.com | |
| **xlayer-mainnet** | X Layer (OKX) | https://www.oklink.com/xlayer | 或 xlayer.blockscout.com |

---

## 测试网（按需查）

| 子图内名称 | 链说明 | 官方区块浏览器 |
|------------|--------|----------------|
| **sepolia** | 以太坊 Sepolia | https://sepolia.etherscan.io |
| **base-sepolia** | Base Sepolia | https://sepolia.basescan.org |
| **arbitrum-sepolia** | Arbitrum Sepolia | https://sepolia.arbiscan.io |
| **unichain-sepolia** | Unichain Sepolia | 见 Unichain 文档 |

---

## Volume 子图额外链（config 目录下的 json）

| 配置文件名 | 链说明 | 官方区块浏览器 |
|------------|--------|----------------|
| mainnet.json | 以太坊主网 | https://etherscan.io |
| arbitrum.json | Arbitrum One | https://arbiscan.io |
| optimism.json | Optimism | https://optimistic.etherscan.io |
| matic.json | Polygon | https://polygonscan.com |
| avalanche.json | Avalanche | https://snowtrace.io |
| celo.json | Celo | https://celoscan.io |
| aurora.json | Aurora | https://aurorascan.dev |
| fantom.json | Fantom | https://ftmscan.com |
| moonbeam.json | Moonbeam | https://moonscan.io |
| xdai.json | Gnosis (原 xDai) | https://gnosisscan.io |
| harmony.json | Harmony | https://harmony.blockscout.com |
| kava.json | Kava | https://kavascan.com |

---

## 使用方式

1. 打开上表中对应链的「官方区块浏览器」。
2. 在首页或 Blocks 页查看 **Latest Block**（或 Last Finalized / Safe Block）。
3. 若要做「最近 N 天」起点：  
   `startBlock ≈ 当前块高 − (N × 该链每日约出块数)`  
   - 主网约 7200/天，Base 约 43200/天，其它链可查该链出块时间估算。
4. 把你查到的**链名 + 当前块高**（若已算好 startBlock 也可一并）发给我，我可以按你的目标（例如只改 mainnet/base，或扩展脚本支持多链）给出具体改法或补丁。

当前仓库里 **仅 mainnet 和 base** 由 `subgraph-sync-blocks.json` + `apply-subgraph-sync-blocks.mjs` 统一改写；其它链的 startBlock 仍在各子图自己的 config/network 里，如需一起用「查到的真实块高」更新，可以说下你要改哪些链（例如只改主网+Base，或含 Arbitrum/Optimism 等），我按你的列表给出修改方案。

---

## 你查到的当前块高（截图汇总，约 2026-03-16）

| 链（子图内名称） | 官方浏览器 | 当前最新块高 |
|------------------|------------|--------------|
| arbitrum-one     | arbiscan.io | **442308851** |
| optimism         | optimistic.etherscan.io | **149022516** |
| matic            | polygonscan.com | **84261889** |
| bsc              | bscscan.com | **86883238** |
| avalanche        | snowtrace.io | **60386426**（C-Chain） |
| celo             | celoscan.io | **61743139** |
| blast-mainnet    | blastscan.io | **32417050** |
| zora-mainnet     | explorer.zora.energy | **43474922** |
| zksync-era       | explorer.zksync.io | Committed **69,095,139** / Verified **69,091,773**（按 batch） |
| worldchain-mainnet | worldscan.org | **27154188** |
| unichain         | unichain.blockscout.com | **42895700** |
| soneium-mainnet  | soneium.blockscout.com | **20254666** |
| monad            | monadscan.com | **61749700** |
| xlayer-mainnet   | oklink.com/xlayer | **54875090** |

**mainnet / base** 起点见 `subgraph-sync-blocks.json`（mainnet≈24661102、base≈44900000；可用 `node scripts/update-subgraph-sync-window.mjs` 滑动窗口）。若需把上表里某几条链的 startBlock 也改成「最近 N 天」起点，可以说链名和 N，我按上表块高帮你算并写出要改的配置位置。
