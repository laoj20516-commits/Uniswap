/**
 * Deploy MerkleDistributor or MerkleDistributorWithDeadline from a generated merkle JSON.
 * Usage:
 *   yarn deploy-from-json --network mainnet -- --input merkle.json --token <ERC20_ADDRESS>
 *   yarn deploy-from-json --network mainnet -- --input merkle.json --token <ERC20_ADDRESS> --with-deadline --end-time <UNIX_TIMESTAMP>
 */
require('../../../scripts/load-env-defaults.cjs')()
require('@nomiclabs/hardhat-ethers')
const { ethers } = require('hardhat')
const fs = require('fs')
const path = require('path')

function parseArgs() {
  const args = process.argv.slice(2)
  let inputPath = null
  let tokenAddress = null
  let withDeadline = false
  let endTime = null
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--input' || args[i] === '-i') {
      inputPath = args[++i]
    } else if (args[i] === '--token' || args[i] === '-t') {
      tokenAddress = args[++i]
    } else if (args[i] === '--with-deadline') {
      withDeadline = true
    } else if (args[i] === '--end-time') {
      endTime = parseInt(args[++i], 10)
    }
  }
  if (!inputPath || !tokenAddress) {
    console.error('Usage: --input <merkle.json> --token <ERC20_ADDRESS> [--with-deadline] [--end-time <UNIX_TIMESTAMP>]')
    process.exit(1)
  }
  if (withDeadline && (endTime == null || isNaN(endTime))) {
    console.error('--with-deadline requires --end-time <UNIX_TIMESTAMP>')
    process.exit(1)
  }
  return { inputPath, tokenAddress, withDeadline, endTime }
}

async function main() {
  const { inputPath, tokenAddress, withDeadline, endTime } = parseArgs()

  // Validate token address
  if (!ethers.utils.isAddress(tokenAddress)) {
    console.error('Invalid ERC20 token address:', tokenAddress)
    process.exit(1)
  }
  const tokenAddressChecksum = ethers.utils.getAddress(tokenAddress)

  const resolved = path.resolve(process.cwd(), inputPath)
  if (!fs.existsSync(resolved)) {
    console.error('Input file not found:', resolved)
    process.exit(1)
  }
  const json = JSON.parse(fs.readFileSync(resolved, 'utf8'))
  const merkleRoot = json.merkleRoot
  const tokenTotal = json.tokenTotal || '0'
  if (!merkleRoot) {
    console.error('JSON must contain merkleRoot')
    process.exit(1)
  }

  // Fail fast on mainnet when env is missing (before any provider call)
  if (process.env.HARDHAT_NETWORK === 'mainnet') {
    if (!process.env.PRIVATE_KEY) {
      console.error('PRIVATE_KEY is required for mainnet deploy. Set it in .env')
      process.exit(1)
    }
    if (!process.env.MAINNET_RPC_URL && !process.env.INFURA_KEY) {
      console.error('Set MAINNET_RPC_URL or INFURA_KEY in .env for mainnet RPC')
      process.exit(1)
    }
  }

  if (withDeadline) {
    const MerkleDistributorWithDeadline = await ethers.getContractFactory('MerkleDistributorWithDeadline')
    const distributor = await MerkleDistributorWithDeadline.deploy(tokenAddressChecksum, merkleRoot, endTime)
    await distributor.deployed()
    console.log('MerkleDistributorWithDeadline deployed at:', distributor.address)
  } else {
    const MerkleDistributor = await ethers.getContractFactory('MerkleDistributor')
    const distributor = await MerkleDistributor.deploy(tokenAddressChecksum, merkleRoot)
    await distributor.deployed()
    console.log('MerkleDistributor deployed at:', distributor.address)
  }

  console.log('Token address:', tokenAddressChecksum)
  console.log('Merkle root:', merkleRoot)
  console.log('Token total to fund (hex):', tokenTotal)
  console.log('Fund the distributor with tokenTotal so users can claim.')
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
