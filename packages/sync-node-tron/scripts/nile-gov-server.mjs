// Local Nile governance signer page. The governance account signs its own 2-of-3 permission update,
// then signers A / B / C co-sign Timelock scheduleBatch / executeBatch for create → upgrade-v2 →
// upgrade-v3, each in their own TronLink account. The server builds unsigned transactions, verifies
// every signature with the chain's signature-weight check and relays the fully signed transaction once.
// Loopback only, Nile only, never reads a private key; broadcasting needs --enable-broadcast.
// With a msig-first config there is no governance account: / redirects to /msig, where A / B / C run
// every action through the contract multisig. /approve is the user authorization page: it states who a
// user authorizes, how much and where the tokens go, then lets the user approve / revoke or sign a Permit2
// transfer in their own wallet.
//
//   node scripts/nile-gov-server.mjs [--config nile-sync-config.local.json] [--port 8780] [--enable-broadcast]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MSIG_FIRST_MODE, NILE, SIGNING_WINDOW_MS } from './gov-core.mjs';
import { NILE_HOST, createChain, deploymentBuildId, errorInterface, loadArtifacts, readEnvValue, root } from './chain.mjs';
import { parseGovConfig } from './gov-deploy.mjs';
import { createGovService } from './gov-service.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
let port = 8780;
let broadcastEnabled = false;
let configPath = path.join(root, 'nile-sync-config.local.json');
try {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--enable-broadcast') broadcastEnabled = true;
    else if (argv[i] === '--port' && argv[i + 1]) port = Number(argv[(i += 1)]);
    else if (argv[i] === '--config' && argv[i + 1]) configPath = path.resolve(root, argv[(i += 1)]);
    else throw Error('Unknown argument ' + argv[i]);
  }
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('--port must be 1024-65535');
  if (!fs.existsSync(configPath)) throw Error(`Missing ${path.basename(configPath)}; copy nile-sync-config.example.json and fill in addresses only`);
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

const HOST = '127.0.0.1';
const ORIGIN = `http://${HOST}:${port}`;
const FEE_LIMIT = 1_000_000_000;
const config = parseGovConfig(JSON.parse(fs.readFileSync(configPath, 'utf8')));
if (config.network !== 'nile') throw Error('config.network must be "nile"');
const msigFirst = config.mode === MSIG_FIRST_MODE;
const apiKey = readEnvValue(path.resolve(root, '..', 'tron-policy', '.env'), 'TRONGRID_API_KEY');
const manifestFile = configPath.replace(/config(\.local)?\.json$/, 'manifest$1.json');
const msigManifestFile = msigFirst ? null : configPath.replace(/sync-config(\.local)?\.json$/, 'msig-manifest$1.json');
const artifacts = loadArtifacts(deploymentBuildId({ manifestFile }));
const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers: apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {}, errors: errorInterface(artifacts) });
const cacheTag = msigFirst ? 'nile-msig-first' : 'nile-gov';
const service = createGovService({
  chain, config, artifacts, broadcastEnabled, feeLimit: FEE_LIMIT,
  manifestFile, msigManifestFile,
  pendingFile: path.join(root, 'cache', `${cacheTag}-pending.json`),
  logFile: path.join(root, 'cache', `${cacheTag}-log.jsonl`),
});
console.log(`build ${artifacts.buildId}`);

const publicConfig = () => ({
  broadcastEnabled,
  chainId: NILE.chainId,
  feeLimit: FEE_LIMIT,
  signingWindowMs: SIGNING_WINDOW_MS,
  config: {
    mode: config.mode,
    governance: config.governance,
    signers: config.signers,
    multisigOwners: config.multisigOwners,
    threshold: config.threshold,
    nodeOwner: config.nodeOwner,
    timelockDelaySeconds: config.delay,
  },
  manifest: service.readManifest(),
  abis: service.abis,
});

const staticRoutes = {
  '/': ['nile-gov.html', 'text/html; charset=utf-8'],
  '/nile-gov.mjs': ['nile-gov.mjs', 'text/javascript; charset=utf-8'],
  '/gov-core.mjs': ['gov-core.mjs', 'text/javascript; charset=utf-8'],
  '/msig': ['nile-msig.html', 'text/html; charset=utf-8'],
  '/nile-msig.mjs': ['nile-msig.mjs', 'text/javascript; charset=utf-8'],
  '/msig-core.mjs': ['msig-core.mjs', 'text/javascript; charset=utf-8'],
  '/approve': ['nile-approve.html', 'text/html; charset=utf-8'],
  '/nile-approve.mjs': ['nile-approve.mjs', 'text/javascript; charset=utf-8'],
  '/approve-core.mjs': ['approve-core.mjs', 'text/javascript; charset=utf-8'],
  '/vendor/ethers.umd.min.js': [path.join('..', 'node_modules', 'ethers', 'dist', 'ethers.umd.min.js'), 'text/javascript; charset=utf-8'],
};
const securityHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  // connect-src stays open because the TronLink-injected tronWeb issues its own node requests from this page.
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src *; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const sendJson = (res, status, body) => res.writeHead(status, { ...securityHeaders, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(body));

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Error('Body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const TXID = /^[0-9a-f]{64}$/;
const postRoutes = {
  '/build-permission': () => service.buildPermission().then(() => service.publicPending()),
  '/build-governance': (b) => service.buildGovernance(String(b?.action), String(b?.phase)).then(() => service.publicPending()),
  '/build-multisig': (b) => {
    const proposalId = b?.proposalId === undefined || b?.proposalId === null ? null : Number(b.proposalId);
    const transfer = b?.transfer ? { asset: String(b.transfer.asset), recipient: String(b.transfer.recipient), amount: String(b.transfer.amount) } : null;
    const ownerChange = b?.ownerChange ? { oldOwner: String(b.ownerChange.oldOwner), newOwner: String(b.ownerChange.newOwner) } : null;
    const operationId = b?.operationId ? String(b.operationId) : null;
    return service.buildMultisig({
      signer: String(b?.signer), step: String(b?.step), action: b?.action ? String(b.action) : null, phase: b?.phase ? String(b.phase) : null, proposalId, transfer, operationId, ownerChange,
    }).then(() => service.publicPending());
  },
  '/signature': (b) => {
    if (!TXID.test(b?.txID ?? '') || typeof b?.signed !== 'object') throw Error('Invalid signature submission');
    return service.submitSignature({ txID: b.txID, signed: b.signed });
  },
  '/broadcast': (b) => {
    if (!TXID.test(b?.txID ?? '')) throw Error('Invalid txID');
    return service.broadcast({ txID: b.txID });
  },
  '/discard': (b) => {
    if (!TXID.test(b?.txID ?? '')) throw Error('Invalid txID');
    return service.discard({ txID: b.txID });
  },
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', ORIGIN);
  console.log(new Date().toISOString(), req.method, url.pathname);
  try {
    if (req.headers.host !== `${HOST}:${port}`) return sendJson(res, 421, { error: 'Unexpected Host header' });
    if (req.method === 'POST') {
      const route = postRoutes[url.pathname];
      if (!route) return sendJson(res, 404, { error: 'Unknown route' });
      if (req.headers.origin !== ORIGIN || !String(req.headers['content-type']).startsWith('application/json')) return sendJson(res, 403, { error: 'Forbidden' });
      return sendJson(res, 200, await route(JSON.parse(await readBody(req, 64 * 1024))));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET, HEAD, POST' }).end();
    if (url.pathname === '/config.json') return sendJson(res, 200, publicConfig());
    if (url.pathname === '/state') return sendJson(res, 200, await service.state());
    if (url.pathname === '/pending') return sendJson(res, 200, { pending: service.publicPending() });
    if (url.pathname === '/receipt') {
      const txID = url.searchParams.get('txID') ?? '';
      if (!TXID.test(txID)) return sendJson(res, 400, { error: 'Invalid txID' });
      return sendJson(res, 200, await service.receipt(txID));
    }
    if (msigFirst && url.pathname === '/') return res.writeHead(302, { ...securityHeaders, Location: '/msig' }).end();
    const route = staticRoutes[url.pathname];
    if (!route) return res.writeHead(404).end();
    const body = fs.readFileSync(path.join(here, route[0]));
    res.writeHead(200, { ...securityHeaders, 'Content-Type': route[1] });
    return res.end(req.method === 'HEAD' ? undefined : body);
  } catch (e) {
    return sendJson(res, 500, { error: e?.message ?? String(e) });
  }
});

server.listen(port, HOST, () => {
  console.log(`Nile governance signer on ${ORIGIN}${msigFirst ? '/msig' : '/'} (mode ${config.mode}; broadcast ${broadcastEnabled ? 'ENABLED' : 'disabled'}; manifest ${service.readManifest() ? 'loaded' : 'not deployed yet'})`);
});
