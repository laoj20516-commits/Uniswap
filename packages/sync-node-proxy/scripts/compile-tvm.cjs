// Compiles packages/sync-node-proxy contracts with TVM solc 0.8.26 (cancun, viaIR). Output: build-tvm/.
// Independent of packages/sync-node-tron/build-tvm (do not mix artifacts).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const OUTPUT = path.join(root, 'build-tvm');
const SETTINGS = Object.freeze({
  optimizer: { enabled: true, runs: 200 },
  evmVersion: 'cancun',
  viaIR: true,
  metadata: { bytecodeHash: 'ipfs', useLiteralContent: true },
});
const CONTRACTS = {
  'contracts/SyncEngineV2.sol': ['SyncEngineV2'],
  'contracts/NodeProxy.sol': ['NodeProxy'],
};

(async () => {
  const loaded = await require('./load-compiler.cjs')('tvm26', process.env.TRON_SOLJSON);
  const compiler = loaded.compiler;
  if (!compiler.version().startsWith('0.8.26')) throw Error('Expected TVM Solidity 0.8.26, got ' + compiler.version());

  const sources = {};
  for (const file of Object.keys(CONTRACTS)) {
    sources[file] = { content: fs.readFileSync(path.join(root, file), 'utf8') };
  }
  const settings = {
    ...SETTINGS,
    outputSelection: {
      '*': {
        '*': [
          'abi',
          'evm.bytecode.object',
          'evm.deployedBytecode.object',
          'evm.deployedBytecode.immutableReferences',
          'storageLayout',
          'metadata',
        ],
      },
    },
  };
  const compileOrThrow = (text) => {
    const output = JSON.parse(compiler.compile(text));
    const errors = (output.errors || []).filter((x) => x.severity === 'error');
    if (errors.length) throw Error(errors.map((x) => x.formattedMessage).join('\n'));
    return output;
  };

  const input = { language: 'Solidity', sources, settings };
  const inputText = JSON.stringify(input, null, 2);
  const output = compileOrThrow(inputText);

  fs.mkdirSync(OUTPUT, { recursive: true });
  fs.writeFileSync(path.join(OUTPUT, 'standard-input.json'), inputText);
  const buildId = crypto.createHash('sha256').update(inputText).digest('hex').slice(0, 12);
  fs.writeFileSync(
    path.join(OUTPUT, 'compiler.json'),
    JSON.stringify(
      {
        package: 'sync-node-proxy',
        buildId: '0.8.26-cancun-ir-' + buildId,
        version: compiler.version(),
        sha256: loaded.sha256,
        url: loaded.url,
        evmVersion: SETTINGS.evmVersion,
        viaIR: SETTINGS.viaIR,
        note: 'Independent of packages/sync-node-tron/build-tvm',
      },
      null,
      2,
    ) + '\n',
  );

  const written = [];
  for (const [file, names] of Object.entries(CONTRACTS)) {
    for (const name of names) {
      const c = output.contracts[file]?.[name];
      if (!c?.evm?.bytecode?.object) throw Error('Missing TVM artifact for ' + file + ':' + name);
      fs.writeFileSync(
        path.join(OUTPUT, name + '.json'),
        JSON.stringify({ sourceName: file, contractName: name, ...c, metadata: undefined }, null, 2) + '\n',
      );
      written.push(name + ' (' + c.evm.deployedBytecode.object.length / 2 + ' bytes)');
    }
  }

  const engine = output.contracts['contracts/SyncEngineV2.sol'].SyncEngineV2;
  const layout = engine.storageLayout?.storage ?? [];
  const entered = layout.find((s) => s.label === 'entered');
  if (!entered || entered.slot !== '0') {
    throw Error('SyncEngineV2.entered must occupy storage slot 0 (Proxy has no other mutable slots); got ' + JSON.stringify(entered));
  }
  fs.writeFileSync(path.join(OUTPUT, 'storage-layout-SyncEngineV2.json'), JSON.stringify(engine.storageLayout, null, 2) + '\n');

  console.log('TVM compiled with ' + compiler.version() + ' buildId=0.8.26-cancun-ir-' + buildId + ': ' + written.join(', '));
  console.log('storage  SyncEngineV2.entered @ slot 0 (ok)');
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
