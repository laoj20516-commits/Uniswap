# @laotl5342/ethers-lib-utils

Production-ready re-export of **ethers v5** `lib/utils` API using `@ethersproject/*` packages.

Use this package when the workspace (or consumer) has **ethers v6** and `import x from 'ethers/lib/utils'` would fail (e.g. backend build that compiles `universal-router` source while root has ethers v6).

## Usage

Replace:

```ts
import { defaultAbiCoder, formatEther, hexlify, joinSignature } from 'ethers/lib/utils'
```

with:

```ts
import { defaultAbiCoder, formatEther, hexlify, joinSignature } from '@laotl5342/ethers-lib-utils'
```

## Exports (ethers v5 utils–compatible)

- **ABI**: `AbiCoder`, `defaultAbiCoder`, `Result`
- **Bytes**: `arrayify`, `hexlify`, `joinSignature`, `splitSignature`, `isHexString`, `hexDataSlice`, `hexConcat`, `hexStripZeros`, `hexZeroPad`, `hexValue`, `hexDataLength`, `stripZeros`, `zeroPad`, `isBytes`, `isBytesLike`
- **Units**: `formatEther`, `formatUnits`, `parseEther`, `parseUnits`
- **Hash**: `id`, `keccak256` (from `@ethersproject/keccak256`)
- **Strings**: `toUtf8Bytes`, `toUtf8String`
- **Address**: `getAddress`, `getContractAddress`, `getCreate2Address`, `isAddress`, `computeAddress`
- **Signing**: `SigningKey`
- **HD**: `HDNode`, `defaultPath`
- **Solidity**: `pack`, `solidityPack`, `solidityKeccak256`
- **Transactions**: `serializeTransaction`, `parseTransaction`, `resolveProperties`

API matches [ethers v5 utils](https://docs.ethers.org/v5/api/utils/).
