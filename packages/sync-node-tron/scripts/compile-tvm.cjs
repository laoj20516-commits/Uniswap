// Compiles contracts/ into build-tvm/ (including storageLayout) with the settings OpenZeppelin TRON 5.6.0 itself
// builds with (tron-solc 0.8.26, evmVersion cancun, viaIR, optimizer 200, literal-content metadata); TVM Cancun
// (TIP-650/651) is active on Nile and mainnet. Contracts already deployed from earlier builds (tv_0.8.25-paris,
// tv_0.8.26-cancun-ir) are reproduced from build-tvm-frozen/ (see verify-frozen-build.mjs), not from this output.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const OUTPUT = path.join(root, 'build-tvm');
const SETTINGS = Object.freeze({
  optimizer: { enabled: true, runs: 200 },
  evmVersion: 'cancun',
  viaIR: true,
  metadata: { bytecodeHash: 'ipfs', useLiteralContent: true },
});
const CONTRACTS = {
  'contracts/proxy/DataNode.sol': ['DataNode'],
  'contracts/logic/EmptyLogic.sol': ['EmptyLogic'],
  'contracts/logic/SyncEngineV2.sol': ['SyncEngineV2'],
  'contracts/logic/SyncEngineV3.sol': ['SyncEngineV3'],
  'contracts/factory/SyncNodeFactory.sol': ['SyncNodeFactory'],
  'contracts/governance/SyncNodeMultisig.sol': ['SyncNodeMultisig'],
  'contracts/account/SyncAccount.sol': ['SyncAccount'],
  'contracts/account/SyncAccountFactory.sol': ['SyncAccountFactory'],
  'contracts/account/LocalAgentRegistry.sol': ['LocalAgentRegistry'],
  'contracts/vault/SyncNodeMultiSigVault.sol': ['SyncNodeMultiSigVault'],
  'contracts/testnet/SyncNodeNileTestUSDT.sol': ['SyncNodeNileTestUSDT'],
  '@openzeppelin/tron-contracts/governance/TimelockController.sol': ['TimelockController'],
  '@openzeppelin/tron-contracts/proxy/TRC1967/TRC1967Proxy.sol': ['TRC1967Proxy'],
};

function listSources(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return listSources(full);
    return e.name.endsWith('.sol') ? [path.relative(root, full).split(path.sep).join('/')] : [];
  });
}

function resolveImport(importPath) {
  const file = importPath.startsWith('@openzeppelin/')
    ? path.join(root, 'node_modules', importPath)
    : path.join(root, importPath);
  if (!fs.existsSync(file)) return { error: 'File not found: ' + importPath };
  return { contents: fs.readFileSync(file, 'utf8') };
}

(async () => {
  const loaded = await require('./load-compiler.cjs')('tvm26', process.env.TRON_SOLJSON);
  const compiler = loaded.compiler;
  if (!compiler.version().startsWith('0.8.26')) throw Error('Expected TVM Solidity 0.8.26');

  const sources = {};
  for (const file of listSources(path.join(root, 'contracts'))) {
    sources[file] = { content: fs.readFileSync(path.join(root, file), 'utf8') };
  }
  for (const file of Object.keys(CONTRACTS)) {
    if (!sources[file]) sources[file] = { content: resolveImport(file).contents };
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
  const compileOrThrow = (text, options) => {
    const output = JSON.parse(compiler.compile(text, options));
    const errors = (output.errors || []).filter((x) => x.severity === 'error');
    if (errors.length) throw Error(errors.map((x) => x.formattedMessage).join('\n'));
    return output;
  };

  // Source order changes AST ids, and with them the ABI order of same-name events and the metadata hash. The
  // first pass only discovers the import closure; the second compiles exactly the bytes saved as standard-input.json.
  const closure = Object.keys(compileOrThrow(JSON.stringify({ language: 'Solidity', sources, settings }), { import: resolveImport }).sources).sort();
  const input = {
    language: 'Solidity',
    sources: Object.fromEntries(closure.map((f) => [f, { content: sources[f]?.content ?? resolveImport(f).contents }])),
    settings,
  };
  const inputText = JSON.stringify(input, null, 2);
  const output = compileOrThrow(inputText, { import: (p) => ({ error: 'Not in standard input: ' + p }) });

  fs.mkdirSync(OUTPUT, { recursive: true });
  fs.writeFileSync(path.join(OUTPUT, 'standard-input.json'), inputText);
  fs.writeFileSync(
    path.join(OUTPUT, 'compiler.json'),
    JSON.stringify(
      { version: compiler.version(), sha256: loaded.sha256, url: loaded.url, evmVersion: SETTINGS.evmVersion, viaIR: SETTINGS.viaIR },
      null,
      2,
    ),
  );

  const written = [];
  for (const [file, names] of Object.entries(CONTRACTS)) {
    for (const name of names) {
      const c = output.contracts[file]?.[name];
      if (!c || !c.evm.bytecode.object) throw Error('Missing TVM artifact for ' + file + ':' + name);
      fs.writeFileSync(
        path.join(OUTPUT, name + '.json'),
        JSON.stringify({ sourceName: file, contractName: name, ...c, metadata: undefined }, null, 2),
      );
      written.push(name + ' (' + c.evm.deployedBytecode.object.length / 2 + ' bytes)');
    }
  }
  console.log('TVM compiled with ' + compiler.version() + ': ' + written.join(', '));
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
