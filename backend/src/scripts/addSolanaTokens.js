/**
 * Script to add real Solana token data to localTokens.json
 *
 * This script adds popular Solana tokens with their real mint addresses
 * and market data structure matching the existing format
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const LOCAL_TOKENS_PATH = path.resolve(__dirname, '../web/localTokens.json')

// Popular Solana tokens with real mint addresses
const SOLANA_TOKENS = [
  {
    chainId: 101,
    chain: "SOLANA",
    address: "So11111111111111111111111111111111111111112", // Wrapped SOL
    symbol: "SOL",
    name: "Solana",
    decimals: 9,
    standard: "NATIVE",
    id: "101:So11111111111111111111111111111111111111112",
    logoURI: "/web/token-logos/101_native.png",
    price: 0, // Will be fetched from market data
    project: {
      id: "sol",
      name: "Solana",
      safetyLevel: "VERIFIED",
      isSpam: false,
      spamCode: null,
      description: "Solana is a high-performance blockchain supporting builders around the world creating crypto apps that scale today.",
      homepageUrl: "https://solana.com",
      twitterName: "solana",
      __typename: "TokenProject",
      tokens: [
        {
          __typename: "Token",
          id: "101:So11111111111111111111111111111111111111112",
          address: "So11111111111111111111111111111111111111112",
          chain: "SOLANA",
          decimals: 9,
          name: "Solana",
          standard: "NATIVE",
          symbol: "SOL",
          feeData: {
            __typename: "FeeData",
            buyFeeBps: "0",
            sellFeeBps: "0"
          }
        }
      ],
      logoURI: "/web/token-logos/101_native.png"
    },
    market: {
      id: "101:So11111111111111111111111111111111111111112:market",
      volume: {
        value: 0,
        id: "101:So11111111111111111111111111111111111111112:volume",
        currency: "USD",
        __typename: "Amount"
      },
      price: {
        __typename: "Amount",
        id: "101:So11111111111111111111111111111111111111112:price",
        value: 0,
        currency: "USD"
      },
      totalValueLocked: {
        value: 0,
        id: "101:So11111111111111111111111111111111111111112:totalValueLocked",
        currency: "USD",
        __typename: "Amount"
      },
      volume24H: {
        value: 0,
        id: "101:So11111111111111111111111111111111111111112:volume24H",
        currency: "USD",
        __typename: "Amount"
      },
      __typename: "TokenMarket",
      priceSource: "JUPITER",
      token: {
        __typename: "Token",
        id: "101:So11111111111111111111111111111111111111112",
        address: "So11111111111111111111111111111111111111112",
        chain: "SOLANA",
        decimals: 9,
        name: "Solana",
        symbol: "SOL",
        standard: "NATIVE"
      }
    }
  },
  {
    chainId: 101,
    chain: "SOLANA",
    address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
    symbol: "USDC",
    name: "USD Coin",
    decimals: 6,
    standard: "SPL",
    id: "101:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    logoURI: "/web/token-logos/101_USDC.png",
    price: 1.0,
    project: {
      id: "usd-coin",
      name: "USD Coin",
      safetyLevel: "VERIFIED",
      isSpam: false,
      spamCode: null,
      description: "USD Coin (USDC) is a fully collateralized US dollar stablecoin.",
      homepageUrl: "https://www.centre.io",
      twitterName: "centre_io",
      __typename: "TokenProject",
      tokens: [
        {
          __typename: "Token",
          id: "101:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
          address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
          chain: "SOLANA",
          decimals: 6,
          name: "USD Coin",
          standard: "SPL",
          symbol: "USDC",
          feeData: {
            __typename: "FeeData",
            buyFeeBps: "0",
            sellFeeBps: "0"
          }
        }
      ],
      logoURI: "/web/token-logos/101_USDC.png"
    },
    market: {
      id: "101:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v:market",
      volume: {
        value: 0,
        id: "101:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v:volume",
        currency: "USD",
        __typename: "Amount"
      },
      price: {
        __typename: "Amount",
        id: "101:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v:price",
        value: 1.0,
        currency: "USD"
      },
      totalValueLocked: {
        value: 0,
        id: "101:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v:totalValueLocked",
        currency: "USD",
        __typename: "Amount"
      },
      volume24H: {
        value: 0,
        id: "101:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v:volume24H",
        currency: "USD",
        __typename: "Amount"
      },
      __typename: "TokenMarket",
      priceSource: "JUPITER",
      token: {
        __typename: "Token",
        id: "101:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        chain: "SOLANA",
        decimals: 6,
        name: "USD Coin",
        symbol: "USDC",
        standard: "SPL"
      }
    }
  },
  {
    chainId: 101,
    chain: "SOLANA",
    address: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
    symbol: "USDT",
    name: "Tether USD",
    decimals: 6,
    standard: "SPL",
    id: "101:Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    logoURI: "/web/token-logos/101_USDT.png",
    price: 1.0,
    project: {
      id: "tether",
      name: "Tether",
      safetyLevel: "VERIFIED",
      isSpam: false,
      spamCode: null,
      description: "Tether gives you the joint benefits of open blockchain technology and traditional currency.",
      homepageUrl: "https://tether.to",
      twitterName: "Tether_to",
      __typename: "TokenProject",
      tokens: [
        {
          __typename: "Token",
          id: "101:Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
          address: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
          chain: "SOLANA",
          decimals: 6,
          name: "Tether USD",
          standard: "SPL",
          symbol: "USDT",
          feeData: {
            __typename: "FeeData",
            buyFeeBps: "0",
            sellFeeBps: "0"
          }
        }
      ],
      logoURI: "/web/token-logos/101_USDT.png"
    },
    market: {
      id: "101:Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB:market",
      volume: {
        value: 0,
        id: "101:Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB:volume",
        currency: "USD",
        __typename: "Amount"
      },
      price: {
        __typename: "Amount",
        id: "101:Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB:price",
        value: 1.0,
        currency: "USD"
      },
      totalValueLocked: {
        value: 0,
        id: "101:Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB:totalValueLocked",
        currency: "USD",
        __typename: "Amount"
      },
      volume24H: {
        value: 0,
        id: "101:Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB:volume24H",
        currency: "USD",
        __typename: "Amount"
      },
      __typename: "TokenMarket",
      priceSource: "JUPITER",
      token: {
        __typename: "Token",
        id: "101:Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
        address: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
        chain: "SOLANA",
        decimals: 6,
        name: "Tether USD",
        symbol: "USDT",
        standard: "SPL"
      }
    }
  },
  {
    chainId: 101,
    chain: "SOLANA",
    address: "JUPyiwrYJFskR4Accmfo5Km36V9tbaS6LpQfFmB4vN9", // JUP
    symbol: "JUP",
    name: "Jupiter",
    decimals: 6,
    standard: "SPL",
    id: "101:JUPyiwrYJFskR4Accmfo5Km36V9tbaS6LpQfFmB4vN9",
    logoURI: "/web/token-logos/101_JUP.png",
    price: 0,
    project: {
      id: "jupiter-exchange-solana",
      name: "Jupiter",
      safetyLevel: "VERIFIED",
      isSpam: false,
      spamCode: null,
      description: "Jupiter is the leading DEX aggregator on Solana.",
      homepageUrl: "https://jup.ag",
      twitterName: "JupiterExchange",
      __typename: "TokenProject",
      tokens: [
        {
          __typename: "Token",
          id: "101:JUPyiwrYJFskR4Accmfo5Km36V9tbaS6LpQfFmB4vN9",
          address: "JUPyiwrYJFskR4Accmfo5Km36V9tbaS6LpQfFmB4vN9",
          chain: "SOLANA",
          decimals: 6,
          name: "Jupiter",
          standard: "SPL",
          symbol: "JUP",
          feeData: {
            __typename: "FeeData",
            buyFeeBps: "0",
            sellFeeBps: "0"
          }
        }
      ],
      logoURI: "/web/token-logos/101_JUP.png"
    },
    market: {
      id: "101:JUPyiwrYJFskR4Accmfo5Km36V9tbaS6LpQfFmB4vN9:market",
      volume: {
        value: 0,
        id: "101:JUPyiwrYJFskR4Accmfo5Km36V9tbaS6LpQfFmB4vN9:volume",
        currency: "USD",
        __typename: "Amount"
      },
      price: {
        __typename: "Amount",
        id: "101:JUPyiwrYJFskR4Accmfo5Km36V9tbaS6LpQfFmB4vN9:price",
        value: 0,
        currency: "USD"
      },
      totalValueLocked: {
        value: 0,
        id: "101:JUPyiwrYJFskR4Accmfo5Km36V9tbaS6LpQfFmB4vN9:totalValueLocked",
        currency: "USD",
        __typename: "Amount"
      },
      volume24H: {
        value: 0,
        id: "101:JUPyiwrYJFskR4Accmfo5Km36V9tbaS6LpQfFmB4vN9:volume24H",
        currency: "USD",
        __typename: "Amount"
      },
      __typename: "TokenMarket",
      priceSource: "JUPITER",
      token: {
        __typename: "Token",
        id: "101:JUPyiwrYJFskR4Accmfo5Km36V9tbaS6LpQfFmB4vN9",
        address: "JUPyiwrYJFskR4Accmfo5Km36V9tbaS6LpQfFmB4vN9",
        chain: "SOLANA",
        decimals: 6,
        name: "Jupiter",
        symbol: "JUP",
        standard: "SPL"
      }
    }
  }
]

function addSolanaTokens() {
  try {
    // Read existing tokens
    const fileContent = fs.readFileSync(LOCAL_TOKENS_PATH, 'utf-8')
    const existingTokens = JSON.parse(fileContent)

    if (!Array.isArray(existingTokens)) {
      throw new Error('localTokens.json is not an array')
    }

    // Check which Solana tokens already exist
    const existingAddresses = new Set()
    existingTokens.forEach(token => {
      if (token.chainId === 101 || token.chain === 'SOLANA') {
        existingAddresses.add(token.address)
      }
    })

    // Filter out tokens that already exist
    const newTokens = SOLANA_TOKENS.filter(token => !existingAddresses.has(token.address))

    if (newTokens.length === 0) {
      console.log('All Solana tokens already exist in localTokens.json')
      return
    }

    // Add new tokens
    const updatedTokens = [...existingTokens, ...newTokens]

    // Write back to file
    fs.writeFileSync(LOCAL_TOKENS_PATH, JSON.stringify(updatedTokens, null, 2), 'utf-8')

    console.log(`Successfully added ${newTokens.length} Solana tokens to localTokens.json:`)
    newTokens.forEach(token => {
      console.log(`  - ${token.symbol} (${token.address})`)
    })
  } catch (error) {
    console.error('Error adding Solana tokens:', error)
    throw error
  }
}

// Run the script
addSolanaTokens()

