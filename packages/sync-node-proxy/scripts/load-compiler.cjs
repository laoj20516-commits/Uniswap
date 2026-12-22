// Loads the pinned TVM 0.8.26 soljson (same pin as packages/sync-node-tron). Uses this package's
// .compiler-cache; requires the `solc` wrapper from ../sync-node-tron/node_modules (no yarn workspace).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const pins = {
  tvm26: {
    file: 'tvm-0.8.26.cjs',
    url: 'https://raw.githubusercontent.com/tronprotocol/solc-bin/main/wasm/soljson-v0.8.26+commit.733b4d28.js',
    sha256: '31fe546b9e6ad74e816d6406dcdb59f3af180f9c1145fd994bd5205d9c8465c1',
  },
};

const SIBLING_SOLC = path.resolve(__dirname, '../../sync-node-tron/node_modules/solc/wrapper.js');
const SIBLING_CACHE = path.resolve(__dirname, '../../sync-node-tron/.compiler-cache');

module.exports = async function loadCompiler(kind = 'tvm26', override) {
  const pin = pins[kind];
  if (!pin) throw Error('Unknown compiler kind ' + kind);
  if (!fs.existsSync(SIBLING_SOLC)) {
    throw Error('Missing ' + SIBLING_SOLC + '; install dependencies in packages/sync-node-tron first');
  }
  const dir = path.resolve(__dirname, '../.compiler-cache');
  fs.mkdirSync(dir, { recursive: true });
  let file = override ? path.resolve(override) : path.join(dir, pin.file);
  if (!fs.existsSync(file) && !override) {
    const shared = path.join(SIBLING_CACHE, pin.file);
    if (fs.existsSync(shared)) {
      fs.copyFileSync(shared, file);
    } else {
      const r = await fetch(pin.url, { signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw Error('Compiler download HTTP ' + r.status);
      const data = Buffer.from(await r.arrayBuffer());
      if (crypto.createHash('sha256').update(data).digest('hex') !== pin.sha256) throw Error('Compiler checksum mismatch');
      fs.writeFileSync(file, data);
    }
  }
  if (!fs.existsSync(file)) throw Error('Compiler path does not exist: ' + file);
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (sha256 !== pin.sha256) throw Error('Compiler checksum mismatch');
  const wrapper = require(SIBLING_SOLC);
  return { compiler: wrapper(require(file)), file, sha256, url: pin.url };
};
module.exports.pins = pins;
