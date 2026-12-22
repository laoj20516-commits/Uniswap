import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {existsSync} from 'node:fs';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {get, createServer} from 'node:https';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLoopbackBackend, createPublicPasskeyGateway} from './unified-auth-rc-20261207/source/packages/syncnode-v2.4/server/public-passkey-gateway.mjs';

const directory = await mkdtemp(join(tmpdir(), 'syncnode-rc-tls-'));
const windowsOpenSsl = join(process.env.ProgramFiles || 'C:/Program Files', 'Git/usr/bin/openssl.exe');
const openssl = process.env.SYNCNODE_TEST_OPENSSL || (process.platform === 'win32' && existsSync(windowsOpenSsl) ? windowsOpenSsl : 'openssl');
const listeners = [];
let gateway;

async function issue(name) {
  const config = join(directory, 'openssl.cnf');
  const certPath = join(directory, name + '.pem');
  const keyPath = join(directory, name + '.key');
  await writeFile(config, '[req]\ndistinguished_name = dn\n[dn]\nCN = localhost\n');
  execFileSync(openssl, ['req', '-config', config, '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:' + name, '-out', certPath, '-keyout', keyPath],
  {stdio: 'pipe', timeout: 15_000});
  return {cert: await readFile(certPath), key: await readFile(keyPath)};
}

async function listen(tls, handler) {
  const server = createServer(tls, handler);
  listeners.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

try {
  const old = await issue('previous.local');
  const next = await issue('localhost');
  const wrongName = await issue('wrong.local');
  const handler = (_req, res) => res.end(JSON.stringify({systemAuthenticated: true}));
  const nextPort = await listen(next, handler);
  const wrongPort = await listen(wrongName, handler);
  const metadata = {};
  const refresh = ({port = nextPort, ca = next.cert} = {}) => createLoopbackBackend({port, ca})('/session', 'GET', metadata);
  assert.equal((await refresh()).status, 200);
  await assert.rejects(refresh({ca: old.cert}), {code: 'DEPTH_ZERO_SELF_SIGNED_CERT'});
  await assert.rejects(refresh({port: wrongPort, ca: wrongName.cert}), {code: 'ERR_TLS_CERT_ALTNAME_INVALID'});

  let app;
  const edge = await listen(next, (req, res) => app(req, res));
  const origin = 'https://localhost:' + edge;
  gateway = app = createPublicPasskeyGateway({origin, backend: createLoopbackBackend({port: nextPort, ca: next.cert}),
    rateDatabase: join(directory, 'rate.sqlite')});
  const result = await new Promise((resolve, reject) => {
    get(origin + '/api/unified-auth/session', {ca: next.cert, family: 4}, res => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    }).on('error', reject);
  });
  assert.equal(result, 200);
  console.log('Fresh certificate: gateway-to-backend TLS and public session endpoint HTTP 200');
  console.log('Previous trust and wrong certificate hostname: both rejected');
} finally {
  await Promise.all(listeners.map(server => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); })));
  gateway?.locals.closeRateDatabase();
  await rm(directory, {recursive: true, force: true});
}
