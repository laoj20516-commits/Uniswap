const { generate } = require('openapi-typescript-codegen');

generate({
  input: './src/data/tradingApi/api.json',
  output: './src/data/tradingApi/__generated__',
  httpClient: 'axios',
  useOptions: true,
  exportServices: true,
  exportModels: true,
});
