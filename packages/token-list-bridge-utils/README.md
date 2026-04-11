# Token List Bridge Utils

## Description
This package contains utility functions used for converting an L1 token list into a cross-chain tokenlist by adding cross-chain mapping information for Arbitrum, Optimism, and Polygon to a given L1 list.

Mappings get added in the form of an extensions field, following this [schema](https://github.com/Uniswap/token-lists/issues/51#issuecomment-952268629).
(Currently does not fill information for origin and destination bridge addresses)

ex:

      "name": "Uniswap",
      "address": "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
      "symbol": "UNI",
      "decimals": 18,
      "chainId": 1,
      "logoURI": "ipfs://QmXttGpZrECX5qCyXbBQiqgQNytVGeZW5Anewvh2jc4psg",
      "extensions": {
        "bridgeInfo": {
          "10": {
            "tokenAddress": "0x6fd9d7AD17242c41f7131d257212c54A0e816691"
          },
          "137": {
            "tokenAddress": "0xb33EaAd8d922B1083446DC23f610c2567fB5180f"
          },
          "42161": {
            "tokenAddress": "0xFa7F8980b0f1E64A2062791cc3b0871572f1F7f0"
          }
        }
      }}
Also adds a "root-level" token entry for each of the L2's that a token maps to.

ex. for Optimism:


    {
      "name": "Uniswap",
      "address": "0x6fd9d7AD17242c41f7131d257212c54A0e816691",
      "symbol": "UNI",
      "decimals": 18,
      "chainId": 10,
      "logoURI": "ipfs://QmXttGpZrECX5qCyXbBQiqgQNytVGeZW5Anewvh2jc4psg",
      "extensions": {
        "bridgeInfo": {
          "1": {
            "tokenAddress": "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984"
          }
        }
      }
    }


## Functions Overview

chainify

 * Adds bridgeInfo to the given token list for Optimism, Polygon and Arbitrum.
 * @param l1TokenListOrPathOrUrl
 * @returns TokenList with l2 bridgeInfo filled


chainifyTokenList

 * Given a chain ID (Optimism, Polygon, or Arbitrum) and a TokenList, returns the TokenList with `extensions` filled.
 * @param chainId chainId to operate on
 * @param l1TokenListOrPathOrUrl either an L1 TokenList object or a path/url to a TokenList
 * @returns L1 TokenList with `extensions` filled for the given network


mergeTokenLists
* Merges two token lists, resolving conflicts to primary list.
 * @param primary primary token list to resolve conflicts to
 * @param secondary secondary token list
 * @returns merged token list

getL1TokenListSource
 * Resolves the L1 token list source (path or URL) using env INPUT_PATH, INPUT_URL, or default (local build path / DEFAULT_L1_TOKENLIST_URL). Used by the generate script and can be used by callers to get a single string source.

getL1TokenList
 * Loads the L1 token list: resolves source via getL1TokenListSource() then fetches/reads and returns TokenList. Use this when you need "complete L1 list" without passing a path/URL.

## Usage (from external package):
### Install Package
`yarn add @uniswap/token-list-bridge-utils`

or

`npm i @uniswap/token-list-bridge-utils`

### Create .env file (Optional)
- By default, the library uses `https://rpc.ankr.com/eth` as the MAINNET_RPC env variable value required by arbitrum-sdk. You can override this value by creating a .env file in your root directory and setting a value for MAINNET_RPC.

  - Sample .env file contents:

    `MAINNET_RPC="https://mainnet.infura.io/v3/<infura key>"`
- Note: If this is not set correctly, the library will throw a NETWORK_ERROR error code.

### Call Function

#### CommonJS
`const bridge_utils  = require('@uniswap/token-list-bridge-utils');`

`let chainifiedList = await bridge_utils.chainify(tokenList);`
#### ESM
`import { chainify } from '@uniswap/token-list-bridge-utils';`

`let chainifiedList = await chainify(tokenList);`

## Generate token list (script)

From this package or from repo root you can generate a chainified JSON file. **L1 list source** is resolved in order:

1. `INPUT_PATH` — local file path (if file exists)
2. `INPUT_URL` — HTTP(S) URL
3. Local build `packages/default-token-list/build/uniswap-default.tokenlist.json` (if exists)
4. Default: `https://tokens.uniswap.org`

So you can run `yarn generate:tokenlist` with no env and get L1 from default URL or from local build when in monorepo.

- **SKIP_CHAINIFY**: set `SKIP_CHAINIFY=1` (or `true`) to skip RPC/chainify and write the L1 list only (no bridgeInfo). Use when the mainnet RPC is flaky or offline.
- **Fallback**: if chainify fails due to RPC errors (e.g. `CALL_EXCEPTION`, `ECONNRESET`, timeouts), the script writes the L1 list only and exits 0 instead of failing.
- **L1 from URL**: if the L1 source is a URL and the request fails (e.g. `ECONNRESET`), the script suggests using `INPUT_PATH` with a local file (e.g. `packages/default-token-list/build/uniswap-default.tokenlist.json` after `yarn build` in default-token-list).

```bash
# Use default L1 source (URL or local build)
yarn generate:tokenlist

# From repo root
yarn build:tokenlist

# Skip chainify (L1 list only, no RPC calls)
SKIP_CHAINIFY=1 yarn generate:tokenlist

# When the default URL is unreachable, use a local L1 list (e.g. after building default-token-list)
SKIP_CHAINIFY=1 INPUT_PATH=../default-token-list/build/uniswap-default.tokenlist.json yarn generate:tokenlist

# Custom input/output
INPUT_URL=https://tokens.uniswap.org yarn generate:tokenlist
INPUT_PATH=./path/to/l1.json OUTPUT_PATH=./out/chainified.json yarn generate:tokenlist
```

The backend can also generate and serve the list: see `backend/src/scripts/generateChainifiedTokenList.ts` and `POST/GET /api/lists/build`.

## Run Tests

`yarn install`

`yarn test`

## DTS User Guide

DTS scaffolds your new library inside `/src`.

To run DTS, use:

```bash
npm start # or yarn start
```

This builds to `/dist` and runs the project in watch mode so any edits you save inside `src` causes a rebuild to `/dist`.

To do a one-off build, use `npm run build` or `yarn build`.
