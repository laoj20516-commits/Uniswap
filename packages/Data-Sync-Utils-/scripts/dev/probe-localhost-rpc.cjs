/**
 * Probe Hardhat localhost JSON-RPC on 127.0.0.1:8545.
 *
 *   node probe-localhost-rpc.cjs              exit 0 if eth_chainId responds, else 1
 *   node probe-localhost-rpc.cjs --code 0x..  exit 0 if the address has contract code, else 1
 */
const http = require('http');

const codeFlag = process.argv.indexOf('--code');
const codeAddress = codeFlag >= 0 ? process.argv[codeFlag + 1] : undefined;
if (codeFlag >= 0 && !/^0x[0-9a-fA-F]{40}$/.test(codeAddress || '')) {
  console.error('--code requires a 0x-prefixed 20-byte address');
  process.exit(1);
}

const request = codeAddress
  ? { jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [codeAddress, 'latest'] }
  : { jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] };

const req = http.request(
  {
    host: '127.0.0.1',
    port: 8545,
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    timeout: 3000,
  },
  (res) => {
    let body = '';
    res.on('data', (chunk) => {
      body += chunk;
    });
    res.on('end', () => {
      try {
        const { result } = JSON.parse(body);
        const ok = codeAddress
          ? typeof result === 'string' && result !== '0x'
          : Boolean(result);
        process.exit(ok ? 0 : 1);
      } catch {
        process.exit(1);
      }
    });
  }
);
req.on('timeout', () => {
  req.destroy();
  process.exit(1);
});
req.on('error', () => process.exit(1));
req.write(JSON.stringify(request));
req.end();
