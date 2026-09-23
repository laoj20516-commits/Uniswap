/**
 * Print official 11-chain ↔ bridgeInfo ↔ backend display matrix.
 * Usage: yarn workspace backend print:crossChainEthCoverage
 */
import { getOfficialCrossChainEthCoverageRows } from '../src/routes/tradingApi/config/officialCrossChainEthBridging.js'

const rows = getOfficialCrossChainEthCoverageRows()
console.log('\nOfficial cross-network ETH coverage (11 chains)\n')
console.table(
  rows.map((r) => ({
    chainId: r.chainId,
    name: r.name,
    bridgeInfo: r.hasTokenListBridgeInfo ? 'yes' : 'no',
    backend: r.backendDisplay ? 'yes' : 'no',
    symbol: r.symbol,
    response: r.responseAddress.slice(0, 14) + '…',
    lookup: r.lookupAddress.slice(0, 14) + '…',
  })),
)
