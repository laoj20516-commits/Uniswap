import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertRegistrationOptions, webAuthnErrorText} from '../web/pwa/webauthn.js';

const page = { protocol: 'https:', hostname: 'syncnode.tail99c1b6.ts.net', origin: 'https://syncnode.tail99c1b6.ts.net:8443' };
const options = {
  challenge: 'A'.repeat(43),
  rpId: page.hostname,
  origin: page.origin,
  user: { id: Buffer.alloc(32, 7).toString('base64url'), name: 'SyncNode device', displayName: 'SyncNode device' },
};

test('should describe WebAuthn failures by their error name', () => {
  assert.match(webAuthnErrorText({ name: 'NotAllowedError', message: 'The request is not allowed' }), /用户取消或系统未允许/);
  assert.equal(webAuthnErrorText({ name: 'InvalidStateError' }), '该凭证可能已经注册');
  assert.equal(webAuthnErrorText({ name: 'NotSupportedError' }), '当前凭证提供程序不支持请求');
  assert.equal(webAuthnErrorText({ name: 'SecurityError' }), '检查 HTTPS、Origin 和 RP ID');
  assert.equal(webAuthnErrorText({ name: 'AbortError' }), '操作被中断，请重新开始');
});

test('should accept a portless RP ID with the exact page origin', () => {
  assert.doesNotThrow(() => assertRegistrationOptions(options, page));
});

test('should reject a registration option whose RP ID includes the port', () => {
  assert.throws(() => assertRegistrationOptions({ ...options, rpId: 'syncnode.tail99c1b6.ts.net:8443' }, page), { name: 'SecurityError' });
  assert.throws(() => assertRegistrationOptions({ ...options, user: { id: '' } }, page), { name: 'SecurityError' });
});
