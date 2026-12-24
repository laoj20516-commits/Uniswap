import {test} from 'node:test';
import assert from 'node:assert/strict';
import {computeLanes, gateDecision, readGate} from '../src/lane-gate.mjs';

const OWNER = 'TCLBgkbfVkJroVBJVqBEsxtPNQEQMTQCLQ';
const json = (status, body) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});

// Verbatim /api/lanes bodies from the V2.5 server (test-v25/multi-owner-isolation.test.mjs harness). The server
// reports depositReady=false once the account KeyVault is configured, so it is not part of the key-vault lane.
const ready = {owner: OWNER, turn: 'KEYVAULT_READY', boundDeviceCount: 1, DEVICE_TRUST_STATUS: 'TRUST_VERIFIED', vaultConfigured: true, depositReady: false};
const unbound = {owner: OWNER, turn: 'DEVICE_BINDING_REQUIRED', boundDeviceCount: 0, DEVICE_TRUST_STATUS: 'PAIRED', vaultConfigured: false, depositReady: false};
const open = lanes => gateDecision({address: OWNER, r52: {enabled: true}, lanes});

test('should open for a fully initialized account exactly as the V2.5 server reports it', () => {
  const decision = open(ready);
  assert.equal(decision.open, true);
  assert.deepEqual(decision.lanes, {deviceBindingReady: true, keyVaultInitializeReady: true, tradeAuthorizationReady: false, trustStatus: 'TRUST_VERIFIED'});
  assert.equal(open({...ready, DEVICE_TRUST_STATUS: 'BOUND'}).open, true);
});

test('should close for an account the V2.5 server says still needs device binding', () => {
  const decision = open(unbound);
  assert.equal(decision.open, false);
  assert.equal(decision.reason, 'DEVICE_BINDING_REQUIRED');
  assert.deepEqual(decision.lanes, {deviceBindingReady: false, keyVaultInitializeReady: false, tradeAuthorizationReady: false, trustStatus: 'PAIRED'});
});

test('should accept only the server trust allow-list for device binding', () => {
  for (const status of ['PAIRED', 'UNPAIRED', 'INCONSISTENT', 'REVOKED', 'BLOCKED', 'bound', '', undefined, null]) {
    assert.equal(computeLanes({...ready, DEVICE_TRUST_STATUS: status}).deviceBindingReady, false, String(status));
  }
  for (const turn of ['DEVICE_BINDING_REQUIRED', 'DEVICE_TRUST_INCONSISTENT']) {
    assert.equal(computeLanes({...ready, turn}).deviceBindingReady, false, turn);
  }
  assert.equal(computeLanes({...ready, boundDeviceCount: 0}).deviceBindingReady, false);
});

test('should treat only a configured account KeyVault as key-vault initialized', () => {
  // Deposit done but InitializeOnly not committed yet: the server reports depositReady=true, vaultConfigured=false.
  const depositedOnly = {...ready, turn: 'WINDOWS_INIT_ONLY', vaultConfigured: false, depositReady: true};
  assert.equal(computeLanes(depositedOnly).keyVaultInitializeReady, false);
  assert.equal(open(depositedOnly).reason, 'KEYVAULT_INIT_REQUIRED');
  assert.equal(computeLanes({...ready, turn: 'PHONE_APPROVE', vaultConfigured: false}).keyVaultInitializeReady, false);
  assert.equal(computeLanes({...ready, vaultConfigured: 'true'}).keyVaultInitializeReady, false);
  // Lanes stay independent: an unbound account with an initialized vault still fails on binding only.
  const vaultOnly = {...unbound, vaultConfigured: true};
  assert.deepEqual([computeLanes(vaultOnly).deviceBindingReady, computeLanes(vaultOnly).keyVaultInitializeReady], [false, true]);
  assert.equal(open(vaultOnly).reason, 'DEVICE_BINDING_REQUIRED');
});

test('should report each closed state with a precise reason', () => {
  const reasons = [
    [{address: OWNER, error: 'V25_UNAVAILABLE'}, 'V25_UNAVAILABLE'],
    [{address: OWNER, r52: {enabled: false}, lanes: ready}, 'R52_DISABLED'],
    [{address: OWNER, r52: {enabled: true}}, 'V25_UNAVAILABLE'],
    [{address: 'TOther', r52: {enabled: true}, lanes: ready}, 'OWNER_MISMATCH'],
    [{address: OWNER, r52: {enabled: true}, lanes: {...ready, DEVICE_TRUST_STATUS: 'REVOKED'}}, 'DEVICE_BINDING_REQUIRED'],
    [{address: OWNER, r52: {enabled: true}, lanes: {...ready, vaultConfigured: false}}, 'KEYVAULT_INIT_REQUIRED'],
  ];
  for (const [input, reason] of reasons) {
    const decision = gateDecision(input);
    assert.equal(decision.open, false, reason);
    assert.equal(decision.reason, reason);
  }
});

test('should never let the trade-authorization lane open or close the gate', () => {
  const blocked = open({...ready, vaultConfigured: false, tradeAuthorizationReady: true});
  assert.equal(blocked.open, false);
  assert.equal(blocked.lanes.tradeAuthorizationReady, true);
  assert.equal(open({...ready, tradeAuthorizationReady: false}).open, true);
  assert.equal(computeLanes({...ready, tradeAuthorizationReady: 'true'}).tradeAuthorizationReady, false);
});

test('should close deterministically on malformed statuses and accept numeric-string device counts', () => {
  for (const lanes of [null, undefined, 'DONE', 42, []]) {
    assert.equal(open(lanes).reason, 'V25_UNAVAILABLE');
  }
  for (const boundDeviceCount of ['many', '1.5', -1, Infinity, null]) {
    assert.equal(open({...ready, boundDeviceCount}).reason, 'DEVICE_BINDING_REQUIRED', String(boundDeviceCount));
  }
  assert.deepEqual(computeLanes({...ready, boundDeviceCount: '1'}), computeLanes({...ready, boundDeviceCount: 1}));
});

test('should read the lanes for the paying address without any login and report outages as closed', async () => {
  const seen = [];
  const decision = await readGate({address: OWNER, fetchImpl: async (url, init) => {
    seen.push([url, init.headers.authorization, init.method ?? 'GET']);
    assert.equal(init.credentials, 'same-origin', 'browser cookies must accompany lane reads');
    return url === 'api/r52/status' ? json(200, {enabled: true}) : json(200, ready);
  }});
  assert.equal(decision.open, true);
  assert.deepEqual(seen, [['api/r52/status', undefined, 'GET'], ['api/lanes?owner=' + OWNER, undefined, 'GET']]);

  const disabled = await readGate({address: OWNER, fetchImpl: async () => json(200, {enabled: false})});
  assert.equal(disabled.reason, 'R52_DISABLED');
  const down = await readGate({address: OWNER, fetchImpl: async () => json(502, {error: 'V25_UNAVAILABLE'})});
  assert.equal(down.reason, 'V25_UNAVAILABLE');
  const thrown = await readGate({address: OWNER, fetchImpl: async () => { throw TypeError('Failed to fetch'); }});
  assert.equal(thrown.reason, 'V25_UNAVAILABLE');
});
