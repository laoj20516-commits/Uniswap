/* eslint-disable */
module.exports = {
  overwrite: true,
  schema: 'http://localhost:8000/subgraphs/name/uniswap/uniswap-v3',
  documents: 'apps/web/src/graphql/**/*.graphql',
  generates: {
    'apps/web/src/graphql/generated.ts': {
      plugins: ['typescript', 'typescript-operations', 'typescript-react-apollo'],
      config: {
        withHooks: true,
        withHOC: false,
        withComponent: false,
      },
    },
  },
}
