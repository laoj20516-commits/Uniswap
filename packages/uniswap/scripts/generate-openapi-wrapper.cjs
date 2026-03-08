const path = require('path');
const fs = require('fs');
const { generate } = require('openapi-typescript-codegen');

const apiJsonPath = path.resolve(__dirname, '../src/data/tradingApi/api.json');
const outputDir = path.resolve(__dirname, '../src/data/tradingApi/__generated__');

async function run() {
  if (!fs.existsSync(apiJsonPath)) {
    console.error('Trading API schema not found at:', apiJsonPath);
    console.error('Run "yarn tradingapi:schema" first to download the schema.');
    process.exit(1);
  }

  let input;
  try {
    const raw = fs.readFileSync(apiJsonPath, 'utf8');
    input = JSON.parse(raw);
  } catch (err) {
    console.error('Failed to read or parse api.json:', err.message);
    process.exit(1);
  }

  try {
    await generate({
      input,
      output: outputDir,
      httpClient: 'axios',
      useOptions: true,
      exportServices: true,
      exportModels: true,
    });
  } catch (err) {
    console.error('OpenAPI codegen failed:', err.message || err);
    if (err.stack) console.error(err.stack);
    process.exit(1);
  }
}

run();
