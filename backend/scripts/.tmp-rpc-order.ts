import { loadRepoEnvDefaultsOnce } from '../src/config/loadRepoEnvDefaults.js'
loadRepoEnvDefaultsOnce()
const { getOrderedRpcUrls } = await import('../src/utils/rpcConfig.js')
console.log(getOrderedRpcUrls(11155111).slice(0, 4).map((u) => new URL(u).host).join(' > '))
