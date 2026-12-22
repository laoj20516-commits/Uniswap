import { computeZksyncCreate2Address } from './computeZksyncCreate2Address'

describe('#computeZksyncCreate2Address', () => {
  // zkSync Era Uniswap V3 factory and pool bytecode hash
  const FACTORY = '0x8FdA5a7a8dCA67BBcDd10F02Fa0649A937215422'
  const POOL_BYTECODE_HASH = '0x010013f177ea1fcbc4520f9a3ca7cd2d1d77959e05aa66484027cb38e712aeed'
  // keccak256(abi.encode(USDC.e 0x3355…aaf4, WETH 0x5AEa…9a91, fee))
  const SALT_FEE_500 = '0xcbdc39e0f7fef6b90ba8ab80f65e08aefd18b85f831c445f837bd5beba972c7e'
  const SALT_FEE_3000 = '0x3b811ef9ae7857bd1a0ec639e9f8839cf6a688dc69823f7bdb7838be9217bac0'

  it('should match the on-chain USDC.e/WETH 0.05% pool returned by factory.getPool', () => {
    expect(computeZksyncCreate2Address(FACTORY, POOL_BYTECODE_HASH, SALT_FEE_500)).toEqual(
      '0x3e3dD517fEC2E70EDdba2a626422a4BA286e8c38'
    )
  })

  it('should match the on-chain USDC.e/WETH 0.3% pool returned by factory.getPool', () => {
    expect(computeZksyncCreate2Address(FACTORY, POOL_BYTECODE_HASH, SALT_FEE_3000)).toEqual(
      '0xff577f0E828a878743Ecc5E2632cbf65ceCf17cF'
    )
  })

  it('should hash empty constructor input when input is omitted', () => {
    expect(computeZksyncCreate2Address(FACTORY, POOL_BYTECODE_HASH, SALT_FEE_3000, '0x')).toEqual(
      computeZksyncCreate2Address(FACTORY, POOL_BYTECODE_HASH, SALT_FEE_3000)
    )
  })

  it('should include the constructor input hash when input is provided', () => {
    // abi.encode(address(0x1111…1111), uint256(42)); expected value from zksync-ethers utils.create2Address
    const input =
      '0x0000000000000000000000001111111111111111111111111111111111111111000000000000000000000000000000000000000000000000000000000000002a'

    expect(computeZksyncCreate2Address(FACTORY, POOL_BYTECODE_HASH, SALT_FEE_3000, input)).toEqual(
      '0xA37d2330d147ea2c9E68b9CD4CF964244E528b3A'
    )
  })

  it('should throw when salt is not 32 bytes', () => {
    expect(() => computeZksyncCreate2Address(FACTORY, POOL_BYTECODE_HASH, '0x1234')).toThrow(
      'Salt must be 32 bytes, got 2'
    )
  })

  it('should throw when bytecode hash is not 32 bytes', () => {
    expect(() => computeZksyncCreate2Address(FACTORY, '0x0100', SALT_FEE_3000)).toThrow(
      'Bytecode hash must be 32 bytes, got 2'
    )
  })
})
