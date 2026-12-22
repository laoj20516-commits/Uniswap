/**
 * Compile Solidity test contracts to `build/*.json` using the workspace `solc`
 * package (standard JSON API). Avoids `ethereum-waffle` CLI, which requires
 * legacy `typechain/dist/TypeChain` and conflicts with root `typechain@8`.
 */
const fs = require('fs')
const path = require('path')

const pkgRoot = path.join(__dirname, '..')
const buildDir = path.join(pkgRoot, 'build')
const contractsRoot = path.join(pkgRoot, 'contracts')

/** @type {{ outFile: string; sourceRel: string; contractName: string }[]} */
const ARTIFACTS = [
  {
    outFile: 'AddressStringUtilTest.json',
    sourceRel: 'contracts/test/AddressStringUtilTest.sol',
    contractName: 'AddressStringUtilTest',
  },
  {
    outFile: 'BabylonianTest.json',
    sourceRel: 'contracts/test/BabylonianTest.sol',
    contractName: 'BabylonianTest',
  },
  {
    outFile: 'BitMathTest.json',
    sourceRel: 'contracts/test/BitMathTest.sol',
    contractName: 'BitMathTest',
  },
  {
    outFile: 'FixedPointTest.json',
    sourceRel: 'contracts/test/FixedPointTest.sol',
    contractName: 'FixedPointTest',
  },
  {
    outFile: 'FullMathTest.json',
    sourceRel: 'contracts/test/FullMathTest.sol',
    contractName: 'FullMathTest',
  },
  {
    outFile: 'SafeERC20NamerTest.json',
    sourceRel: 'contracts/test/SafeERC20NamerTest.sol',
    contractName: 'SafeERC20NamerTest',
  },
  {
    outFile: 'NamerTestFakeCompliantERC20.json',
    sourceRel: 'contracts/test/SafeERC20NamerTest.sol',
    contractName: 'NamerTestFakeCompliantERC20',
  },
  {
    outFile: 'NamerTestFakeNoncompliantERC20.json',
    sourceRel: 'contracts/test/SafeERC20NamerTest.sol',
    contractName: 'NamerTestFakeNoncompliantERC20',
  },
  {
    outFile: 'NamerTestFakeOptionalERC20.json',
    sourceRel: 'contracts/test/SafeERC20NamerTest.sol',
    contractName: 'NamerTestFakeOptionalERC20',
  },
  {
    outFile: 'TransferHelperTest.json',
    sourceRel: 'contracts/test/TransferHelperTest.sol',
    contractName: 'TransferHelperTest',
  },
  {
    outFile: 'TransferHelperTestFakeERC20Compliant.json',
    sourceRel: 'contracts/test/TransferHelperTest.sol',
    contractName: 'TransferHelperTestFakeERC20Compliant',
  },
  {
    outFile: 'TransferHelperTestFakeERC20Noncompliant.json',
    sourceRel: 'contracts/test/TransferHelperTest.sol',
    contractName: 'TransferHelperTestFakeERC20Noncompliant',
  },
  {
    outFile: 'TransferHelperTestFakeFallback.json',
    sourceRel: 'contracts/test/TransferHelperTest.sol',
    contractName: 'TransferHelperTestFakeFallback',
  },
]

function collectSources() {
  /** @type {Record<string, { content: string }>} */
  const sources = {}
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, ent.name)
      if (ent.isDirectory()) {
        walk(abs)
      } else if (ent.name.endsWith('.sol')) {
        const rel = path.relative(pkgRoot, abs).replace(/\\/g, '/')
        sources[rel] = { content: fs.readFileSync(abs, 'utf8') }
      }
    }
  }
  walk(contractsRoot)
  return sources
}

function main() {
  const solc = require('solc')
  const sources = collectSources()
  const input = {
    language: 'Solidity',
    sources,
    settings: {
      optimizer: { enabled: true, runs: 999999 },
      evmVersion: 'istanbul',
      outputSelection: {
        '*': {
          '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'],
        },
      },
    },
  }

  const output = JSON.parse(solc.compile(JSON.stringify(input)))
  const errors = (output.errors || []).filter((e) => e.severity === 'error')
  if (errors.length > 0) {
    console.error(errors.map((e) => e.formattedMessage || e.message).join('\n'))
    process.exit(1)
  }

  if (!output.contracts) {
    console.error('solc: no contracts in output')
    process.exit(1)
  }

  fs.mkdirSync(buildDir, { recursive: true })

  for (const { outFile, sourceRel, contractName } of ARTIFACTS) {
    const byFile = output.contracts[sourceRel]
    if (!byFile || !byFile[contractName]) {
      console.error(
        `Missing compiled contract ${contractName} in ${sourceRel} (have: ${byFile ? Object.keys(byFile).join(', ') : '—'})`
      )
      process.exit(1)
    }
    const c = byFile[contractName]
    const bytecodeObj = c.evm && c.evm.bytecode && c.evm.bytecode.object
    const bytecode =
      bytecodeObj && bytecodeObj.length > 0 ? `0x${bytecodeObj}` : '0x'
    const deployed =
      c.evm &&
      c.evm.deployedBytecode &&
      c.evm.deployedBytecode.object &&
      c.evm.deployedBytecode.object.length > 0
        ? `0x${c.evm.deployedBytecode.object}`
        : bytecode

    const artifact = {
      contractName,
      abi: c.abi,
      bytecode,
      deployedBytecode: deployed,
    }
    fs.writeFileSync(
      path.join(buildDir, outFile),
      JSON.stringify(artifact, null, 2) + '\n',
      'utf8'
    )
  }
}

main()
