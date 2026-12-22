import { Contract, ContractFactory, ContractInterface, Signer } from 'ethers'

type Artifact = {
  abi: ContractInterface
  bytecode: string
}

/** Same shape as ethereum-waffle `deployContract`, without pulling `@ethereum-waffle/compiler` / legacy typechain. */
export async function deployContract(
  wallet: Signer,
  artifact: Artifact,
  args: unknown[] = [],
  overrides?: { gasLimit?: number }
): Promise<Contract> {
  const factory = new ContractFactory(
    artifact.abi,
    artifact.bytecode,
    wallet
  )
  const contract = await factory.deploy(...args, overrides ?? {})
  await contract.deployed()
  return contract
}
