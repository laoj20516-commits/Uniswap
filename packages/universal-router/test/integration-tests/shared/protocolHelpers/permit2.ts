import { AllowanceTransfer, PermitBatch, PermitSingle } from '@laotl5342/permit2-sdk'
import { SignerWithAddress } from '@nomiclabs/hardhat-ethers/signers'
import hre from 'hardhat'
import { IPermit2 } from '../../../typechain'

export type { PermitBatch, PermitDetails, PermitSingle } from '@laotl5342/permit2-sdk'

function getChainId(): number {
  return hre.network.config.chainId ?? 1
}

/**
 * Production-aligned Permit2 allowance signing: SDK typed data + local Hardhat signer.
 * Use `getSigners()[1]` (bob), not impersonated mainnet whales — see `seedMainnetTestBalances`.
 */
async function signAllowancePermitData(
  permit: PermitSingle | PermitBatch,
  signer: SignerWithAddress,
  permit2Address: string
): Promise<string> {
  const { domain, types, values } = AllowanceTransfer.getPermitData(permit, permit2Address, getChainId())
  return signer._signTypedData(domain, types, values)
}

export async function getPermitSignature(
  permit: PermitSingle,
  signer: SignerWithAddress,
  permit2: IPermit2
): Promise<string> {
  const nextNonce = (await permit2.allowance(signer.address, permit.details.token, permit.spender)).nonce
  permit.details.nonce = nextNonce
  return signAllowancePermitData(permit, signer, permit2.address)
}

export async function getPermitBatchSignature(
  permit: PermitBatch,
  signer: SignerWithAddress,
  permit2: IPermit2
): Promise<string> {
  for (const i in permit.details) {
    const nextNonce = (await permit2.allowance(signer.address, permit.details[i].token, permit.spender)).nonce
    permit.details[i].nonce = nextNonce
  }

  return signAllowancePermitData(permit, signer, permit2.address)
}
