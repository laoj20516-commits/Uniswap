import { ethers } from 'hardhat'
import type { Contract } from 'ethers'

/**
 * Deploy NFTDescriptor with its EIP-170 split dependency NFTDescriptorPriceString.
 * Production-correct linking: each library stays within the 24kB code-size limit.
 */
export async function deployNFTDescriptorLibrary(): Promise<Contract> {
  const priceStringFactory = await ethers.getContractFactory('NFTDescriptorPriceString')
  const priceString = await priceStringFactory.deploy()
  const nftDescriptorLibraryFactory = await ethers.getContractFactory('NFTDescriptor', {
    libraries: {
      NFTDescriptorPriceString: priceString.address,
    },
  })
  return nftDescriptorLibraryFactory.deploy()
}
