/**
 * GraphQL queries for mainnet/gateway API: chains list and DID ↔ non-EVM address mappings.
 * Use when querying the mainnet API that exposes chains(first) and didToNonEvmAddresses(first).
 */

import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

/**
 * Query chains and DID-to-nonEVM mappings from mainnet API.
 * - chains(first): id, chainName, didToNonEvmAddress { id }, nonEvmAddressToDid { id }
 * - didToNonEvmAddresses(first): id, did, nonEvmAddress, chain { id }
 */
export const GET_CHAINS_AND_DID_MAPPINGS_QUERY: DocumentNode = gql`
  query GetChainsAndDidMappings($firstChains: Int!, $firstDidMappings: Int!) {
    chains(first: $firstChains) {
      id
      chainName
      didToNonEvmAddress {
        id
      }
      nonEvmAddressToDid {
        id
      }
    }
    didToNonEvmAddresses(first: $firstDidMappings) {
      id
      did
      nonEvmAddress
      chain {
        id
      }
    }
  }
`
