import axios from 'axios';

const GQL = 'https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3';

export async function getPoolFromSubgraph(poolAddress: string) {
  const { data } = await axios.post(GQL, {
    query: `
      query ($id: ID!) {
        pool(id: $id) {
          id
          token0 { id symbol decimals name }
          token1 { id symbol decimals name }
          feeTier
          liquidity
          totalValueLockedUSD
          volumeUSD
        }
      }`,
    variables: { id: poolAddress.toLowerCase() },
  });
  return data.data.pool;
}
