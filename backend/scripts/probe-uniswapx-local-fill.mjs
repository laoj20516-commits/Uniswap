/**
 * One-shot probe: rebuild fixture → cosign → deal DAI → reactor.execute on Anvil.
 * Run from repo: yarn workspace backend tsx scripts/probe-uniswapx-local-fill.mjs
 * Requires Anvil on :8545.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const __dirname = path.dirname(fileURLToPath(import.meta.url))

const { BigNumber } = require('@ethersproject/bignumber')
const { joinSignature, concat, hexlify, hexZeroPad } = require('@ethersproject/bytes')
const { Interface } = require('@ethersproject/abi')
const { Contract } = require('@ethersproject/contracts')
const { keccak256 } = require('@ethersproject/keccak256')
const { JsonRpcProvider } = require('@ethersproject/providers')
const { Wallet } = require('@ethersproject/wallet')
const {
  UnsignedV2DutchOrder,
  V2DutchOrderBuilder,
  CosignedV2DutchOrder,
} = require('@laotl5342/uniswapx-sdk')

const RPC = 'http://127.0.0.1:8545'
const SWAPPER = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'
const SWAPPER_KEY = '0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97'
const COSIGNER_KEY = '0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6'
const FILLER_KEY = '0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356'
const DAI = '0x6B175474E89094C44Da98b954EedeAC495271d0F'
const ZERO = '0x0000000000000000000000000000000000000000'
const ERC20 = [
  'function balanceOf(address) view returns (uint256)',
  'function approve(address,uint256) returns (bool)',
]
const REACTOR_EXECUTE_INTERFACE = new Interface([
  'function execute((bytes order, bytes sig) signedOrder)',
])

async function anvilRpc(method, params) {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const json = await res.json()
  if (json.error) throw new Error(json.error.message ?? 'rpc error')
  return json.result
}

async function dealErc20(token, holder, amount) {
  const amountHex = hexZeroPad(amount.toHexString(), 32)
  const provider = new JsonRpcProvider(RPC, 1)
  const erc20 = new Contract(token, ERC20, provider)
  for (const slot of [0, 1, 2, 3, 9]) {
    const loc = keccak256(concat([hexZeroPad(holder, 32), hexZeroPad(hexlify(slot), 32)]))
    await anvilRpc('anvil_setStorageAt', [token, loc, amountHex])
    const onChain = await erc20.balanceOf(holder)
    if (onChain.eq(amount)) {
      console.log('deal ok slot', slot, onChain.toString())
      return
    }
  }
  throw new Error(`deal failed balance=${(await erc20.balanceOf(holder)).toString()}`)
}

async function main() {
  const fixturePath = path.resolve(
    __dirname,
    '../../apps/web/cypress/fixtures/uniswapx-v2/quote1.json',
  )
  const q = JSON.parse(readFileSync(fixturePath, 'utf8'))
  const unsigned0 = UnsignedV2DutchOrder.parse(q.quote.encodedOrder, 1)
  const cosigner = new Wallet(COSIGNER_KEY)
  const deadline = Math.floor(Date.now() / 1000) + 1800
  const rebuilt = V2DutchOrderBuilder.fromOrder(unsigned0)
    .deadline(deadline)
    .swapper(SWAPPER)
    .cosigner(cosigner.address)
    .nonFeeRecipient(SWAPPER)
    .buildPartial()

  const now = Math.floor(Date.now() / 1000)
  const cosignerData = {
    decayStartTime: now,
    decayEndTime: now + 60,
    exclusiveFiller: ZERO,
    exclusivityOverrideBps: BigNumber.from(0),
    inputOverride: BigNumber.from(0),
    outputOverrides: rebuilt.info.outputs.map(() => BigNumber.from(0)),
  }
  const digest = rebuilt.cosignatureHash(cosignerData)
  const cosignature = joinSignature(cosigner._signingKey().signDigest(digest))
  const cosigned = CosignedV2DutchOrder.fromUnsignedOrder(rebuilt, cosignerData, cosignature)
  console.log('cosigned hash', cosigned.hash(), 'reactor', cosigned.info.reactor)

  const provider = new JsonRpcProvider(RPC, 1)
  const swapper = new Wallet(SWAPPER_KEY, provider)
  const filler = new Wallet(FILLER_KEY, provider)
  const permit = rebuilt.permitData()
  const sig = await swapper._signTypedData(permit.domain, permit.types, permit.values)
  console.log('permit signed')

  const resolved = cosigned.resolve({ timestamp: now })
  console.log('out amount', resolved.outputs[0].amount.toString())

  await dealErc20(DAI, filler.address, resolved.outputs[0].amount.mul(2))
  await anvilRpc('anvil_setBalance', [
    filler.address,
    '0x' +
      BigNumber.from('10000000000000000000').toHexString().replace(/^0x/, '').padStart(64, '0'),
  ])

  const dai = new Contract(DAI, ERC20, filler)
  await (await dai.approve(cosigned.info.reactor, resolved.outputs[0].amount.mul(2))).wait()
  const reactor = new Contract(cosigned.info.reactor, REACTOR_EXECUTE_INTERFACE, filler)
  try {
    const tx = await reactor.execute({ order: cosigned.serialize(), sig })
    const receipt = await tx.wait()
    console.log('EXECUTE OK', receipt.transactionHash)
  } catch (e) {
    console.error('EXECUTE FAIL', e.shortMessage || e.message)
    if (e.data) console.error('data', e.data)
    if (e.error?.message) console.error('inner', e.error.message)
    process.exitCode = 1
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
