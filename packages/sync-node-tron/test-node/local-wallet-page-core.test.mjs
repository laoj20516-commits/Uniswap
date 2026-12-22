import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as pageCore from '../scripts/local-wallet-page-core.mjs';
import * as virtualAddress from '../scripts/virtual-address-core.mjs';
import { receiverConfirmProblems, recipientNotice } from '../scripts/wallet-transfer-page-core.mjs';
import { PLAN_FINAL } from '../scripts/local-wallet-core.mjs';
import {
  PLAN_FINAL_STATES,
  TRANSFER_ROUTE,
  confirmTransfer,
  isFinalPlan,
  keepPolling,
  reconfirmNotice,
  requestInputs,
  retireIfEnded,
  reusableRequestId,
} from '../scripts/local-wallet-page-core.mjs';

const B = 'TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD';
const B2 = 'TSkZdkY7VSkMGto9gisVnxhKFgiGcJzbF7';
const stored = { requestId: 'EB0jCiAzJ75FUxYNRyNSH9B2', planId: '32a52e2d5ad17ed8fefa36a7', inputs: { recipient: B, amount: '5' } };

test('should reuse the stored requestId only when B and amount repeat the stored request', () => {
  assert.equal(reusableRequestId(stored, requestInputs(` ${B} `, ' 5 ')), stored.requestId);
  assert.equal(reusableRequestId(stored, requestInputs(B2, '1')), null);
  assert.equal(reusableRequestId(stored, requestInputs(B, '1')), null);
  assert.equal(reusableRequestId(stored, requestInputs(B2, '5')), null);
});

test('should mint a fresh requestId when nothing reusable is stored', () => {
  const inputs = requestInputs(B, '5');
  assert.equal(reusableRequestId(null, inputs), null);
  assert.equal(reusableRequestId({ requestId: stored.requestId, planId: stored.planId }, inputs), null);
  assert.equal(reusableRequestId({ ...stored, inputs: null }, inputs), null);
  assert.equal(reusableRequestId({ ...stored, requestId: '' }, inputs), null);
});

test('should treat only server-final plan states as finished (EXPIRED stays open until cancelled)', () => {
  assert.deepEqual([...PLAN_FINAL_STATES], [...PLAN_FINAL]);
  for (const state of ['SUCCESS', 'FAILED', 'CANCELLED']) assert.equal(isFinalPlan({ state }), true, state);
  for (const state of ['PREPARED', 'APPROVED', 'WAITING_CAPACITY', 'SIGNED', 'SUBMITTED', 'UNKNOWN', 'EXPIRED']) {
    assert.equal(isFinalPlan({ state }), false, state);
  }
  assert.equal(isFinalPlan(undefined), false);
});

test('should stay loadable in the browser (no node: imports) and be served next to the page', () => {
  const src = fs.readFileSync(new URL('../scripts/local-wallet-page-core.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /from ['"]node:/);
  const page = fs.readFileSync(new URL('../scripts/nile-local-wallet.mjs', import.meta.url), 'utf8');
  assert.match(page, /from '\/local-wallet-page-core\.mjs'/);
  const server = fs.readFileSync(new URL('../scripts/nile-passkey-server.mjs', import.meta.url), 'utf8');
  assert.match(server, /'\/local-wallet-page-core\.mjs': \['local-wallet-page-core\.mjs', JS\]/);
});

// ---------------------------------------------------------------- "确认转账" click (no WebAuthn)

const planView = (overrides = {}) => ({ planId: 'plan-1', requestId: 'req-00000001', state: 'APPROVED', to: B, running: true, ...overrides });

/** A fake page environment: records every API call and every save, and fails on any WebAuthn use. */
function page({ replies, storedRequest = null }) {
  const calls = [];
  const saves = [];
  let minted = 0;
  const queue = [...replies];
  return {
    calls,
    saves,
    get stored() { return saves.length ? saves.at(-1) : storedRequest; },
    deps: (inputs) => ({
      inputs,
      stored: saves.length ? saves.at(-1) : storedRequest,
      api: async (route, body) => {
        calls.push({ route, body });
        const next = queue.shift();
        return typeof next === 'function' ? next(body) : next;
      },
      mintRequestId: async () => `minted-${String(++minted).padStart(4, '0')}`,
      save: (v) => saves.push(v),
    }),
  };
}

/** Every WebAuthn entry the browser offers throws during the test body. */
async function withoutWebAuthn(fn) {
  const hadNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const used = [];
  const trap = (name) => () => { used.push(name); throw Error(`WebAuthn must not be used for a transfer (${name})`); };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { credentials: { get: trap('credentials.get'), create: trap('credentials.create') } },
  });
  try {
    await fn();
  } finally {
    if (hadNavigator) Object.defineProperty(globalThis, 'navigator', hadNavigator);
    else delete globalThis.navigator;
  }
  assert.deepEqual(used, []);
}

test('should send one transfer request with only requestId, recipient and amount, without WebAuthn', async () => {
  await withoutWebAuthn(async () => {
    const env = page({ replies: [(body) => ({ planId: 'plan-1', requestId: body.requestId, status: 'PREPARING', plan: planView({ requestId: body.requestId }) })] });
    const out = await confirmTransfer(env.deps(requestInputs(B, '1.25')));
    assert.equal(out.status, 'PREPARING');
    assert.equal(env.calls.length, 1);
    assert.equal(env.calls[0].route, TRANSFER_ROUTE);
    assert.deepEqual(Object.keys(env.calls[0].body).sort(), ['amount', 'recipient', 'requestId']);
    assert.deepEqual(env.calls[0].body, { requestId: 'minted-0001', recipient: B, amount: '1.25' });
    assert.deepEqual(env.saves[0], { requestId: 'minted-0001', planId: null, inputs: { recipient: B, amount: '1.25' } }, 'saved before sending');
    assert.deepEqual(env.stored, { requestId: 'minted-0001', planId: 'plan-1', inputs: { recipient: B, amount: '1.25' } });
  });
});

test('should reuse the saved requestId when the click is retried after a lost response', async () => {
  const env = page({
    replies: [
      () => { throw Error('network error'); },
      (body) => ({ planId: 'plan-1', requestId: body.requestId, status: 'PREPARING', resumed: true, plan: planView({ requestId: body.requestId }) }),
    ],
  });
  await assert.rejects(confirmTransfer(env.deps(requestInputs(B, '5'))), /network error/);
  await confirmTransfer(env.deps(requestInputs(B, '5')));
  assert.equal(env.calls.length, 2);
  assert.equal(env.calls[1].body.requestId, env.calls[0].body.requestId);
});

test('should not re-send a transfer that already succeeded', async () => {
  const storedRequest = { requestId: 'req-done-0001', planId: 'plan-done', inputs: { recipient: B, amount: '5' } };
  const done = page({
    storedRequest,
    replies: [{ planId: 'plan-done', requestId: 'req-done-0001', status: 'SUCCESS', resumed: true, plan: planView({ planId: 'plan-done', state: 'SUCCESS', running: false }) }],
  });
  const out = await confirmTransfer(done.deps(requestInputs(B, '5')));
  assert.equal(out.plan.state, 'SUCCESS');
  assert.equal(done.calls.length, 1, 'the original result is shown, nothing re-sent');
  assert.equal(done.calls[0].body.requestId, 'req-done-0001');
});

const expiredReply = (requestId, planId = 'plan-exp') => ({
  planId,
  requestId,
  status: 'CANCELLED',
  resumed: true,
  reconfirm: 'AUTHORIZATION_EXPIRED',
  message: '本次授权已过期，请重新确认',
  plan: planView({ planId, requestId, state: 'CANCELLED', running: false }),
});
const newPlanReply = (body) => ({ planId: 'plan-new', requestId: body.requestId, status: 'PREPARING', plan: planView({ planId: 'plan-new', requestId: body.requestId }) });

test('should stop at an expired authorization and create a new request only on the next explicit click', async () => {
  const env = page({
    storedRequest: { requestId: 'req-exp-00001', planId: 'plan-exp', inputs: { recipient: B, amount: '5' } },
    replies: [expiredReply('req-exp-00001'), newPlanReply],
  });
  const out = await confirmTransfer(env.deps(requestInputs(B, '5')));
  assert.equal(env.calls.length, 1, 'no implicit second request under a new id');
  assert.equal(env.calls[0].body.requestId, 'req-exp-00001');
  assert.equal(out.reconfirm, 'AUTHORIZATION_EXPIRED');
  assert.match(reconfirmNotice(out), /^本次授权已过期，请重新确认/);
  assert.match(reconfirmNotice({ ...out, message: undefined }), /^本次授权已过期，请重新确认/, 'decided by the code, not the server text');
  assert.equal(env.stored.ended, true, 'the old requestId is retired');
  assert.equal(reusableRequestId(env.stored, requestInputs(B, '5')), null);

  const next = await confirmTransfer(env.deps(requestInputs(B, '5')));
  assert.equal(env.calls.length, 2);
  assert.equal(env.calls[1].body.requestId, 'minted-0001', 'the user clicked again: a new request');
  assert.equal(next.planId, 'plan-new');
  assert.equal(next.reconfirm, undefined);
});

test('should treat a cancelled or failed request the same way: notice first, new id only after another click', async () => {
  for (const state of ['CANCELLED', 'FAILED']) {
    const env = page({
      storedRequest: { requestId: 'req-end-00001', planId: 'plan-end', inputs: { recipient: B, amount: '5' } },
      replies: [{ planId: 'plan-end', requestId: 'req-end-00001', resumed: true, plan: planView({ planId: 'plan-end', state, running: false }) }],
    });
    const out = await confirmTransfer(env.deps(requestInputs(B, '5')));
    assert.equal(env.calls.length, 1, state);
    assert.equal(out.reconfirm, 'PLAN_ENDED', state);
    assert.match(reconfirmNotice(out), /再次点击「确认转账」/, state);
    assert.doesNotMatch(reconfirmNotice(out), /授权已过期/, state);
    assert.equal(env.stored.ended, true, state);
  }
});

test('should keep the original requestId on network retries, even when the server expired it meanwhile', async () => {
  const env = page({
    replies: [() => { throw Error('network error'); }, (body) => expiredReply(body.requestId), newPlanReply],
  });
  await assert.rejects(confirmTransfer(env.deps(requestInputs(B, '5'))), /network error/);
  const out = await confirmTransfer(env.deps(requestInputs(B, '5')));
  assert.equal(env.calls[1].body.requestId, env.calls[0].body.requestId, 'retry reuses the id');
  assert.equal(out.reconfirm, 'AUTHORIZATION_EXPIRED');
  assert.equal(env.calls.length, 2, 'the retry did not mint a new authorization');
  await confirmTransfer(env.deps(requestInputs(B, '5')));
  assert.equal(env.calls[2].body.requestId, 'minted-0002');
});

test('should retire the stored requestId only when its own plan ended without moving funds', () => {
  const mine = { requestId: 'req-1', planId: 'plan-1', inputs: { recipient: B, amount: '5' } };
  for (const state of ['CANCELLED', 'FAILED']) assert.deepEqual(retireIfEnded(mine, { planId: 'plan-1', state }), { ...mine, ended: true }, state);
  for (const state of ['SUCCESS', 'APPROVED', 'WAITING_CAPACITY', 'SIGNED', 'SUBMITTED', 'UNKNOWN', 'EXPIRED']) {
    assert.equal(retireIfEnded(mine, { planId: 'plan-1', state }), mine, state);
  }
  assert.equal(retireIfEnded(mine, { planId: 'plan-other', state: 'CANCELLED' }), mine);
  assert.equal(retireIfEnded({ ...mine, planId: null }, { planId: 'plan-1', state: 'CANCELLED' }).ended, undefined);
  assert.equal(retireIfEnded(null, { planId: 'plan-1', state: 'CANCELLED' }), null);
  assert.equal(retireIfEnded(mine, null), mine);
});

test('should mint a new requestId when B or the amount changes', async () => {
  const env = page({
    storedRequest: stored,
    replies: [(body) => ({ planId: 'plan-2', requestId: body.requestId, plan: planView({ planId: 'plan-2', requestId: body.requestId, to: B2 }) })],
  });
  await confirmTransfer(env.deps(requestInputs(B2, '5')));
  assert.equal(env.calls[0].body.requestId, 'minted-0001');
});

test('should remember the open plan on a conflict without reusing it for the new terms', async () => {
  const env = page({ replies: [{ conflict: planView({ planId: 'plan-open', requestId: 'req-open-0001' }), message: '已有未完成的转账' }] });
  const out = await confirmTransfer(env.deps(requestInputs(B, '1')));
  assert.ok(out.conflict);
  assert.deepEqual(env.stored, { requestId: 'req-open-0001', planId: 'plan-open', inputs: null });
  assert.equal(reusableRequestId(env.stored, requestInputs(B, '1')), null);
});

test('should keep polling only while the server works on the plan or reclaims resources', () => {
  assert.equal(keepPolling(null), false);
  assert.equal(keepPolling({ state: 'APPROVED', running: true }), true);
  assert.equal(keepPolling({ state: 'APPROVED', running: false }), false, 'an interrupted run waits for a click');
  assert.equal(keepPolling({ state: 'WAITING_CAPACITY', running: false }), false);
  for (const state of ['SIGNED', 'SUBMITTED', 'UNKNOWN']) assert.equal(keepPolling({ state, running: false }), true, state);
  assert.equal(keepPolling({ state: 'SUCCESS', progress: { reclaiming: true } }), true);
  assert.equal(keepPolling({ state: 'SUCCESS', progress: { reclaiming: false } }), false);
  assert.equal(keepPolling({ state: 'CANCELLED' }), false);
});

test('should keep WebAuthn in login, passkey binding and wallet unlock, never in a transfer', () => {
  const src = fs.readFileSync(new URL('../scripts/nile-local-wallet.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /navigator\.credentials/);
  const handler = src.slice(src.indexOf("$('btn-transfer').onclick"), src.indexOf("$('btn-new').onclick"));
  assert.ok(handler.length > 0);
  assert.doesNotMatch(handler, /webauthn|startAuthentication|startRegistration|credentials/);
  assert.match(handler, /正在准备转账/);
  assert.match(handler, /confirmTransfer\(/);
  const login = src.slice(src.indexOf("$('btn-login').onclick"), src.indexOf("$('btn-logout').onclick"));
  assert.match(login, /startAuthentication\(/);
  for (const old of ['/local-wallet/plan', '/local-wallet/approve', '/local-wallet/execute']) assert.ok(!src.includes(old), old);

  const html = fs.readFileSync(new URL('../scripts/nile-local-wallet.html', import.meta.url), 'utf8');
  assert.match(html, /id="btn-transfer"[^>]*>确认转账</);
  assert.match(html, /id="transfer-summary"/);
  assert.doesNotMatch(html, /btn-approve|btn-plan|btn-execute/);
});

test('should show the reconfirm notice and unlock the button instead of sending again, and retire ended plans seen by polling', () => {
  const src = fs.readFileSync(new URL('../scripts/nile-local-wallet.mjs', import.meta.url), 'utf8');
  const handler = src.slice(src.indexOf("$('btn-transfer').onclick"), src.indexOf("$('btn-new').onclick"));
  assert.equal(handler.match(/confirmTransfer\(/g)?.length, 1);
  assert.doesNotMatch(handler, /mintRequestId\(\)/);
  assert.match(handler, /if \(out\.reconfirm\) \{[^}]*reconfirmNotice\(out\)[^}]*lockTransfer\(false\)/);
  const show = src.slice(src.indexOf('function showPlan'), src.indexOf("$('btn-transfer').onclick"));
  assert.match(show, /retireIfEnded\(/);
  const poll = src.slice(src.indexOf('function schedulePoll'), src.indexOf('const stored = loadRequest()'));
  assert.match(poll, /retireIfEnded\(/);
});


test('page buttons bind and unlock the wallet through the dedicated passkey routes without creating transfers', async () => {
  const elements = new Map();
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, { value: '', textContent: '', hidden: true, disabled: false, checked: false, addEventListener() {} });
    return elements.get(id);
  };
  const calls = []; let enabled = false; let loggedIn = true; let locked = false; let registrations = 0; let assertions = 0;
  const config = () => ({ network: 'Nile', chainId: 3448148188, owner: B, keySource: 'TRONLINK', authenticated: loggedIn, locked,
    user: { displayName: 'owner', username: 'owner', owner: B }, csrfToken: 'csrf',
    tronlink: { unlockMethod: loggedIn ? 'PASSWORD' : null }, originalNative: { configured: true, platformSupported: true }, tronlinkPasskey: { enabled }, states: { unlockable: true, keyLoaded: !locked } });
  const source = fs.readFileSync(new URL('../scripts/nile-local-wallet.mjs', import.meta.url), 'utf8')
    .replace(/^import .*;\r?\n/gm, '');
  const context = vm.createContext({ ...pageCore, ...virtualAddress, receiverConfirmProblems, recipientNotice, setTimeout, clearTimeout, console,
    document: { getElementById: el, addEventListener() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    SimpleWebAuthnBrowser: {
      startRegistration: async ({ optionsJSON }) => { assert.equal(optionsJSON.extensions?.prf, undefined); registrations++; return { id: 'synthetic', clientExtensionResults: { credProps: { rk: true } } }; },
      startAuthentication: async () => { assertions++; return { id: 'synthetic', response: { userHandle: 'synthetic-handle' }, clientExtensionResults: {} }; },
    },
    fetch: async (route, opts = {}) => {
      const body = opts.body ? JSON.parse(opts.body) : null; calls.push({ route, body });
      let data;
      if (route === '/auth/session') data = config();
      else if (route.endsWith('/register/options') || route.endsWith('/unlock/options')) data = { options: {} };
      else if (route.endsWith('/register/verify')) data = { options: {} };
      else if (route.endsWith('/bind/verify')) { enabled = true; data = { ok: true }; }
      else if (route.endsWith('/unlock/verify') || route === '/local-wallet/original-passkey/unlock') { loggedIn = true; locked = false; data = { ok: true, csrfToken: 'new-csrf' }; }
      else if (route === '/local-wallet/lock') { loggedIn = false; locked = true; data = { ok: true }; }
      else throw Error(`unexpected request: ${route}`);
      return { ok: true, status: 200, json: async () => data };
    },
  });
  vm.runInContext(source, context); await new Promise(r => setImmediate(r));
  assert.equal(el('btn-passkey-enable').disabled, false);
  await el('btn-passkey-enable').onclick();
  assert.equal(registrations, 1); assert.equal(assertions, 1); assert.equal(enabled, true);
  await el('btn-lock').onclick(); assert.equal(el('btn-passkey-unlock').hidden, false);
  await el('btn-passkey-unlock').onclick(); assert.equal(assertions, 2); assert.equal(locked, false);
  assert.deepEqual(calls.filter(c => c.route.includes('/passkey/')).map(c => c.route), [
    '/local-wallet/passkey/register/options', '/local-wallet/passkey/register/verify', '/local-wallet/passkey/bind/verify',
    '/local-wallet/passkey/unlock/options', '/local-wallet/passkey/unlock/verify',
  ]);
  await el('btn-lock').onclick();
  assert.equal(el('btn-original-native-unlock').hidden, false);
  await el('btn-original-native-unlock').onclick();
  assert.equal(assertions, 2, 'original native unlock does not ask the browser to impersonate the extension');
  assert.equal(calls.filter(c => c.route === '/local-wallet/original-passkey/unlock').length, 1);
  assert.equal(calls.some(c => c.route === '/local-wallet/transfers'), false);
  for (const c of calls.filter(c => c.body?.response)) assert.deepEqual(c.body.response.clientExtensionResults, {});
});
