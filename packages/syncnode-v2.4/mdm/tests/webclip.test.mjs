import {readFileSync} from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {buildWebClipProfile} from '../webclip/profile-generator.mjs';
import {validateWebClipProfile} from '../webclip/profile-validator.mjs';
import {webClipConfig} from '../webclip/webclip-config.mjs';
import {createApp} from '../../server/app.mjs';

const icon = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../webclip/icon.png'));

test('should build a removable fullscreen Web Clip profile for the existing PWA', () => {
  const xml = buildWebClipProfile();
  const profile = validateWebClipProfile(xml, webClipConfig, icon);
  assert.equal(profile.PayloadContent[0].URL, 'https://syncnode.tail99c1b6.ts.net:8443/pwa/');
  assert.equal(profile.PayloadContent[0].PayloadType, 'com.apple.webClip.managed');
  assert.equal(xml.includes('PayloadRemovalDisallowed'), true);
  assert.equal(profile.PayloadRemovalDisallowed, false);
});

test('should reject a Web Clip whose URL or payload type changed', () => {
  const xml = buildWebClipProfile();
  assert.throws(() => validateWebClipProfile(xml.replace('https://syncnode.tail99c1b6.ts.net:8443/pwa/', 'https://syncnode.tail99c1b6.ts.net:8443/admin/')));
  assert.throws(() => validateWebClipProfile(xml.replace('com.apple.webClip.managed', 'com.apple.mdm')));
  assert.throws(() => validateWebClipProfile(xml.replace('<true/>', '<false/>')));
});

test('should offer the profile as a download without enrolling a device', async t => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-webclip-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const server = http.createServer(createApp({dir, adminToken: 'a'.repeat(40)}));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const response = await new Promise((resolve, reject) => {
    const request = http.request({host: '127.0.0.1', port: server.address().port, path: '/pwa/SyncNodeDevice.mobileconfig', method: 'GET'}, result => {
      let raw = '';
      result.on('data', chunk => { raw += chunk; });
      result.on('end', () => resolve({status: result.statusCode, type: result.headers['content-type'], disposition: result.headers['content-disposition'], body: raw}));
    });
    request.on('error', reject);
    request.end();
  });
  assert.equal(response.status, 200);
  assert.match(response.type, /application\/x-apple-aspen-config/);
  assert.match(response.disposition, /SyncNodeDevice\.mobileconfig/);
  validateWebClipProfile(response.body, webClipConfig, icon);
  assert.equal(fs.existsSync(path.join(dir, 'state.json')), false);
});
