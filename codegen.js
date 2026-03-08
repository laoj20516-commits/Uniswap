/* eslint-disable */
export const overwrite = true;
export const schema = 'http://localhost:8000/subgraphs/name/uniswap/uniswap-v3';
export const documents = 'apps/web/src/graphql/**/*.graphql';
export const generates = {
  'apps/web/src/graphql/generated.ts': {
    plugins: ['typescript', 'typescript-operations', 'typescript-react-apollo'],
    config: {
      withHooks: true,
      withHOC: false,
      withComponent: false,
    },
  },
};
