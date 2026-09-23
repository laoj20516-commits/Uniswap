import { ethers } from 'hardhat'
import * as fs from 'fs'
import * as path from 'path'
import { PERMIT2_MAINNET } from '../hardhat.config'

const DEPLOYMENTS_DIR = path.join(__dirname, '..', 'deployments')

async function main() {
  const forkUrl =
    process.env.ETH_RPC_URL ||
    process.env.MAINNET_RPC_URL ||
    process.env.REACT_APP_RPC_URL_1

  if (!forkUrl && !process.env.HARDHAT_NETWORK) {
    console.warn(
      '[deploy-spender] No ETH_RPC_URL / MAINNET_RPC_URL — hardhat may run without mainnet fork state.',
    )
  }

  const permit2Address = process.env.PERMIT2_ADDRESS ?? PERMIT2_MAINNET
  const [deployer] = await ethers.getSigners()
  const owner = process.env.SPENDER_OWNER ?? deployer.address

  console.log('Deploying Spender with:')
  console.log('  permit2:', permit2Address)
  console.log('  owner:  ', owner)
  console.log('  deployer:', deployer.address)

  const Spender = await ethers.getContractFactory('Spender')
  const spender = await Spender.deploy(permit2Address, owner)
  await spender.waitForDeployment()

  const spenderAddress = await spender.getAddress()
  const network = await ethers.provider.getNetwork()

  const record = {
    contract: 'Spender',
    address: spenderAddress,
    permit2: permit2Address,
    owner,
    chainId: Number(network.chainId),
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
  }

  fs.mkdirSync(DEPLOYMENTS_DIR, { recursive: true })
  const outFile = path.join(
    DEPLOYMENTS_DIR,
    `spender-chain-${network.chainId}.json`,
  )
  fs.writeFileSync(outFile, JSON.stringify(record, null, 2))

  console.log('\nSpender deployed:', spenderAddress)
  console.log('Wrote:', outFile)
  console.log('\nSet in apps/web/.env.local:')
  console.log(`REACT_APP_SPENDER_ADDRESS=${spenderAddress}`)
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
