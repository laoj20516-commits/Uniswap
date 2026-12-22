import { expect } from 'chai';
import { spawn } from 'child_process';
import http from 'http';
import net from 'net';
import {
  isTcpPortInUse,
  runChildCommand,
  stopManagedProcess,
  waitForLocalRpc,
} from '../scripts/local-drill';

function listen(server: net.Server | http.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Server did not expose a TCP address'));
        return;
      }
      resolve(address.port);
    });
  });
}

function close(server: net.Server | http.Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
}

describe('local drill orchestration', function () {
  this.timeout(10_000);

  it('detects whether a TCP port is occupied', async function () {
    const server = net.createServer();
    const port = await listen(server);
    expect(await isTcpPortInUse(port)).to.equal(true);
    await close(server);
    expect(await isTcpPortInUse(port)).to.equal(false);
  });

  it('waits for a valid JSON-RPC chain response', async function () {
    const server = http.createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        result: '0x7a69',
      }));
    });
    const port = await listen(server);
    expect(await waitForLocalRpc(undefined, 2_000, port)).to.equal(31337);
    await close(server);
  });

  it('propagates child command failures', async function () {
    let thrown: unknown;
    try {
      await runChildCommand(
        process.execPath,
        ['-e', 'process.exit(7)'],
        { stdio: 'ignore' }
      );
    } catch (error) {
      thrown = error;
    }
    expect(String(thrown)).to.include('exit code 7');
  });

  it('stops only the managed child process', async function () {
    const child = spawn(
      process.execPath,
      ['-e', 'setInterval(() => undefined, 1000)'],
      {
        detached: process.platform !== 'win32',
        stdio: 'ignore',
        windowsHide: true,
      }
    );
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
    const exited = new Promise<void>(resolve => child.once('exit', () => resolve()));
    await stopManagedProcess(child);
    await exited;
    expect(child.exitCode !== null || child.signalCode !== null).to.equal(true);
  });
});
