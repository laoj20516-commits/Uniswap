import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { networks as tronNetworks } from './network-registry.mjs';

const allowedStages = new Set(['pairing', 'connected', 'disconnected', 'rejected', 'invalid_qr', 'preview_ready', 'permissions_updated']);
const networks = new Set(Object.values(tronNetworks).map(network => network.caip2));

export function validPairingEnvelope(uri, now = Date.now()) {
  if (typeof uri !== 'string' || uri.length > 2048) return false;
  const match = /^wc:([a-f0-9]{64})@2\?([^\s#]+)$/i.exec(uri);
  if (!match || /%(?![a-f\d]{2})/i.test(match[2])) return false;
  const params = new URLSearchParams(match[2]);
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length || keys.some(key =>
    !['symKey', 'relay-protocol', 'relay-data', 'expiryTimestamp', 'methods'].includes(key))) return false;
  const key = params.get('symKey');
  if (!/^[a-f0-9]{64}$/i.test(key ?? '') || params.get('relay-protocol') !== 'irn') return false;
  if (createHash('sha256').update(Buffer.from(key, 'hex')).digest('hex') !== match[1].toLowerCase()) return false;
  const expiry = params.get('expiryTimestamp');
  return expiry === null || (/^\d{1,12}$/.test(expiry) && Number(expiry) > Math.floor(now / 1000));
}

function forwardToDocker(container, body) {
  return new Promise(resolve => {
    const child = spawn('docker', ['exec', '-i', container, 'python', '-B', '/integration/rc2_forward.py'], {
      stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, timeout: 5000,
    });
    child.once('error', () => resolve(false));
    child.once('close', code => resolve(code === 0));
    child.stdin.on('error', () => resolve(false));
    child.stdin.end(body);
  });
}

export function createRc2Telemetry(env = process.env, fetcher = fetch) {
  const endpoint = env.SYNCNODE_GATEWAY_URL;
  const key = env.SYNCNODE_GATEWAY_TOKEN;
  const container = env.SYNCNODE_GATEWAY_DOCKER_CONTAINER;
  const docker = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,110}-event-gateway-1$/.test(container ?? '');
  const http = /^http:\/\/127\.0\.0\.1:\d{1,5}\/api\/wallet$/.test(endpoint ?? '') &&
    /^[a-zA-Z0-9]{32,}$/.test(key ?? '');
  if (!docker && !http) return () => {};
  let pending = 0;
  return (network, stage, session) => {
    if (pending >= 8 || !networks.has(network) || !allowedStages.has(stage)) return;
    const body = JSON.stringify({network, stage, ...(['valid', 'invalid'].includes(session) ? {session} : {})});
    pending++;
    return Promise.resolve().then(async () => {
      if (docker) return forwardToDocker(container, body);
      const response = await fetcher(endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + key},
        body,
        signal: AbortSignal.timeout(1500),
      });
      await response.body?.cancel();
      return response.ok;
    }).catch(() => false).finally(() => { pending--; });
  };
}
