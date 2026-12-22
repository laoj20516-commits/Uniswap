/**
 * Serve Vue3 lab console + vendored Vue ESM (experimental).
 */
import {createServer} from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const consoleDir = path.join(root, 'web', 'console');
const vueSrc = path.join(root, 'node_modules', 'vue', 'dist', 'vue.esm-browser.js');
const vendorDir = path.join(consoleDir, 'vendor');

fs.mkdirSync(vendorDir, {recursive: true});
if (fs.existsSync(vueSrc)) {
  fs.copyFileSync(vueSrc, path.join(vendorDir, 'vue.esm-browser.js'));
}

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const server = createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  let rel = url === '/' ? '/index.html' : url;
  if (rel.startsWith('/vendor/')) {
    // ok
  } else if (!rel.startsWith('/')) {
    rel = `/${rel}`;
  }
  const file = path.normalize(path.join(consoleDir, rel.replace(/^\//, '')));
  if (!file.startsWith(consoleDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  const ext = path.extname(file);
  res.writeHead(200, {
    'content-type': mime[ext] || 'application/octet-stream',
    'cache-control': 'no-store',
    'x-lab-console': 'vue3-experimental',
  });
  res.end(fs.readFileSync(file));
});

server.listen(0, '127.0.0.1', () => {
  const {port} = server.address();
  console.log(JSON.stringify({ok: true, url: `http://127.0.0.1:${port}/`, vueVendored: fs.existsSync(path.join(vendorDir, 'vue.esm-browser.js'))}, null, 2));
});
