import {test} from 'node:test';
import assert from 'node:assert/strict';
import {brotliDecompressSync, gunzipSync} from 'node:zlib';
import {createAssetCache, etagMatches, pickEncoding} from '../static-assets.mjs';

const BUNDLE = Buffer.from('export const lane = "deviceBindingReady";\n'.repeat(2000));

function fakeFiles(files) {
  const reads = [];
  return {
    reads,
    read: async url => { reads.push(String(url)); return files[url].content; },
    statFile: async url => ({mtimeMs: files[url].mtimeMs, size: files[url].content.length}),
  };
}

test('should prefer brotli, then gzip, and honour refusals with q=0', () => {
  assert.equal(pickEncoding('gzip, deflate, br, zstd'), 'br');
  assert.equal(pickEncoding('gzip, deflate'), 'gzip');
  assert.equal(pickEncoding('br;q=0, gzip;q=0.8'), 'gzip');
  assert.equal(pickEncoding('*'), 'br');
  assert.equal(pickEncoding('*;q=0'), 'identity');
  assert.equal(pickEncoding('br;q=0, *;q=0'), 'identity');
  for (const header of [undefined, '', 'identity', 'deflate', 'br;q=abc']) assert.equal(pickEncoding(header), 'identity', String(header));
});

test('should serve compressed variants that decode back to the exact bundle', async () => {
  const files = fakeFiles({'app.js': {content: BUNDLE, mtimeMs: 1}});
  const load = createAssetCache(files);
  const asset = await load('app.js', 'text/javascript');
  assert.ok(asset.variants.br.length < BUNDLE.length / 4, 'brotli must shrink the bundle substantially');
  assert.deepEqual(brotliDecompressSync(asset.variants.br), BUNDLE);
  assert.deepEqual(gunzipSync(asset.variants.gzip), BUNDLE);
  assert.match(asset.etag, /^"[A-Za-z0-9_-]{27}"$/);
});

test('should compress once per build and recompress when the file changes', async () => {
  const entries = {'app.js': {content: BUNDLE, mtimeMs: 1}};
  const files = fakeFiles(entries);
  const load = createAssetCache(files);
  const first = await load('app.js', 'text/javascript');
  assert.equal(await load('app.js', 'text/javascript'), first);
  assert.equal(files.reads.length, 1);

  entries['app.js'] = {content: Buffer.concat([BUNDLE, Buffer.from('// rebuilt\n')]), mtimeMs: 2};
  const rebuilt = await load('app.js', 'text/javascript');
  assert.equal(files.reads.length, 2);
  assert.notEqual(rebuilt.etag, first.etag);
  assert.deepEqual(brotliDecompressSync(rebuilt.variants.br), entries['app.js'].content);
});

test('should leave images and tiny files uncompressed', async () => {
  const png = Buffer.alloc(4096, 7);
  const files = fakeFiles({'icon.png': {content: png, mtimeMs: 1}, 'tiny.js': {content: Buffer.from('x'), mtimeMs: 1}});
  const load = createAssetCache(files);
  assert.deepEqual(Object.keys((await load('icon.png', 'image/png')).variants), ['identity']);
  assert.deepEqual(Object.keys((await load('tiny.js', 'text/javascript')).variants), ['identity']);
});

test('should match If-None-Match only for the same representation', () => {
  const etag = '"abc-br"';
  assert.equal(etagMatches('"abc-br"', etag), true);
  assert.equal(etagMatches('W/"abc-br"', etag), true);
  assert.equal(etagMatches('"old", "abc-br"', etag), true);
  assert.equal(etagMatches('*', etag), true);
  for (const header of [undefined, '', '"abc"', '"abc-gzip"', '"abc-br-x"']) assert.equal(etagMatches(header, etag), false, String(header));
});
