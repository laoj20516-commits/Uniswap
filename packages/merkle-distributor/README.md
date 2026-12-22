# @laotl5342/merkle-distributor

[![Tests](https://github.com/Uniswap/merkle-distributor/workflows/Tests/badge.svg)](https://github.com/Uniswap/merkle-distributor/actions?query=workflow%3ATests)
[![Lint](https://github.com/Uniswap/merkle-distributor/workflows/Lint/badge.svg)](https://github.com/Uniswap/merkle-distributor/actions?query=workflow%3ALint)

Distributes ERC20 tokens according to a Merkle root. Supports **reasons parsing** (socks/lp/user) in the balance map and a **deadline variant** that allows the owner to withdraw unclaimed tokens after the claim window.

## Features

- **Reasons parsing**: Input can use the new format `{ address, earnings, reasons }` where `reasons` is a comma/semicolon/space-separated string. Parsed flags `isSOCKS`, `isLP`, `isUser` are attached to every claim. Use `parseReasons(reasons)` or `parseBalanceMap(...)`; each claim in the output includes `flags: ReasonFlags`.
- **MerkleDistributorWithDeadline**: Same as `MerkleDistributor` plus an `endTime`. Claims are only allowed before `endTime`; after that, only the owner can call `withdraw()` to pull unclaimed tokens back. Implements `IMerkleDistributorWithDeadline`.

## Local Development

The following assumes the use of `node@>=16`.

### Install Dependencies

`yarn`

### Compile Contracts

`yarn compile`

### Run Tests

`yarn test`

Tests use **@nomiclabs/hardhat-ethers** and a minimal in-package chai plugin (`test/support/chai-ethers.ts`) for `revertedWith` and `emit().withArgs()`, so **ethereum-waffle** and **typechain** are not required and tests run in the monorepo without resolution conflicts.

### Generate Merkle root and claims (with optional reasons)

- **Input formats**:  
  - Old: `{ "0xAddress": "amount" }` (hex string or number).  
  - New: array of `{ address, earnings, reasons }` (e.g. `reasons: "socks,user"`).
- Generate and print to stdout:  
  `yarn generate-merkle-root --input <path>`
- Generate and write to file:  
  `yarn generate-merkle-root --input <path> -o merkle.json`  
  Output JSON: `merkleRoot`, `tokenTotal`, `claims` (each with `index`, `amount`, `proof`, `flags`).

### Verify Merkle root and proofs

`yarn verify-merkle-root -i merkle.json`  
Validates every proof in the file and recomputes the root from claims (order-independent). Exits with code 1 if any proof fails.

### Deploy distributor from generated JSON

**Mainnet (one-shot):**

```bash
yarn deploy-from-json --network mainnet -- --input merkle.json --token <ERC20_TOKEN_ADDRESS>
```

Requires in `.env`: `PRIVATE_KEY` and either `MAINNET_RPC_URL` (e.g. Alchemy/QuickNode) or `INFURA_KEY`. Copy `.env.example` to `.env` and fill the values.

Deploy **MerkleDistributor** (no deadline):

```bash
yarn deploy-from-json --network mainnet -- --input merkle.json --token <ERC20_TOKEN_ADDRESS>
```

Deploy **MerkleDistributorWithDeadline** (claim window ends at `endTime`, then owner can withdraw):

```bash
yarn deploy-from-json --network mainnet -- --input merkle.json --token <ERC20_TOKEN_ADDRESS> --with-deadline --end-time <UNIX_TIMESTAMP>
```

Then **fund the distributor**: transfer `tokenTotal` (from the same merkle JSON) of the ERC20 to the printed distributor address so users can claim.

### Complete flow (end-to-end)

1. **Prepare balances**  
   Create a JSON file (e.g. `balances.json`) in old format `{ "0xAddr": "amount" }` or new format `[{ "address": "0x...", "earnings": "0x...", "reasons": "socks,user" }]`.

2. **Generate merkle tree and claims**  
   `yarn generate-merkle-root -i balances.json -o merkle.json`

3. **Verify**  
   `yarn verify-merkle-root -i merkle.json`  
   Ensure all proofs verify and the reconstructed root matches.

4. **Deploy**  
   `yarn deploy-from-json --network mainnet -- --input merkle.json --token <TOKEN_ADDRESS>`  
   (Add `--with-deadline --end-time <TS>` for the deadline variant.)

5. **Fund**  
   Transfer `tokenTotal` (from `merkle.json`) of the token to the deployed distributor address.

6. **Publish claims**  
   Publish `merkle.json` (or just the `claims` object) via IPFS or your API so users can fetch their proof and call `claim(index, account, amount, merkleProof)` on the distributor contract.
