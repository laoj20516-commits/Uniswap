import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('./', import.meta.url));
const parent = fileURLToPath(new URL('../', import.meta.url));

test('restricted Launcher runtime can load its own server and cannot read the parent workspace or spawn', () => {
  const script = `
    import assert from 'node:assert/strict';
    import {readFileSync} from 'node:fs';
    import {spawnSync} from 'node:child_process';
    import {createServer} from './server.mjs';
    const server = createServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/health');
      assert.equal(response.status, 200);
    } finally {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    assert.equal(process.permission.has('fs.read', process.argv[1]), false);
    assert.throws(() => readFileSync(process.argv[1]), {code:'ERR_ACCESS_DENIED'});
    assert.throws(() => spawnSync(process.execPath, ['--version']), {code:'ERR_ACCESS_DENIED'});
    assert.equal(process.permission.has('fs.write', process.cwd()), false);
  `;
  const result = spawnSync(process.execPath, ['--permission', '--allow-fs-read=.', '--input-type=module',
    '-e', script, parent], {cwd:root, encoding:'utf8'});
  assert.equal(result.status, 0, result.stderr);
});
