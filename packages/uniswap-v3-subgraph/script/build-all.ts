import { build } from './utils/deploy-utils'

const networks = [
  'arbitrum-one',
  'avalanche',
  'base',
  'blast-mainnet',
  'bsc',
  'celo',
  'ethereum',
  'matic',
  'optimism',
  'soneium-mainnet',
  'unichain-mainnet',
  'worldchain-mainnet',
  'zksync-era',
  'zora-mainnet'
]

async function buildAllNetworks(): Promise<void> {
  console.log('Starting build for all networks...\n')

  for (const network of networks) {
    try {
      console.log(`\n=== Building for ${network} ===`)
      await build(network, 'v3')
      console.log(`✅ Successfully built for ${network}`)
    } catch (error) {
      console.error(`❌ Failed to build for ${network}:`, error)
    }
  }

  console.log('\n=== Build process completed ===')
}

buildAllNetworks().catch(console.error)