import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWalletConnectDiagnosticReport,
  classifyWalletConnectFailure,
  createDiagnosticRecorder,
  sanitizeDiagnosticText,
} from '../web/v25/walletconnect-diagnostics.mjs';
import { resolveNetworkStatus } from '../web/v25/network-identity.mjs';

test('classifies by observed stage before looking at the error text', () => {
  assert.equal(classifyWalletConnectFailure(Error('x'), {stage: 'config'}).category, 'CONFIG_UNAVAILABLE');
  assert.equal(classifyWalletConnectFailure(Error('x'), {stage: 'sdk_import'}).category, 'SDK_LOAD_FAILED');
  assert.equal(classifyWalletConnectFailure(Error('x'), {stage: 'adapter_init'}).category, 'ADAPTER_INIT_FAILED');
  assert.equal(classifyWalletConnectFailure(Error('x'), {stage: 'config'}).basis, 'STAGE_OBSERVED');
});

test('classifies connect-stage failures and marks message-based ones as heuristic', () => {
  const scope = classifyWalletConnectFailure({cause: {code: 5100}});
  assert.deepEqual([scope.category, scope.basis], ['SCOPE_REJECTED', 'ERROR_CODE']);
  assert.equal(classifyWalletConnectFailure({code: 5000}).category, 'USER_REJECTED');
  assert.equal(classifyWalletConnectFailure(Error('User rejected the request')).basis, 'ERROR_MESSAGE_HEURISTIC');
  assert.equal(classifyWalletConnectFailure(Error('Missing account')).category, 'MISSING_ACCOUNT');
  assert.equal(classifyWalletConnectFailure(Error('Modal closed by user')).category, 'MODAL_CLOSED_OR_CANCELLED');
  assert.equal(classifyWalletConnectFailure(Error('Proposal expired')).category, 'RELAY_TIMEOUT');
  assert.equal(classifyWalletConnectFailure(Error('WebSocket connection failed')).category, 'RELAY_UNAVAILABLE');
});

test('does not invent a cause: unrecognised or empty errors stay UNKNOWN', () => {
  for (const input of [Error('something odd'), undefined, null, {}, 'str']) {
    const result = classifyWalletConnectFailure(input);
    assert.equal(result.category, 'UNKNOWN');
    assert.equal(result.basis, 'UNCLASSIFIED');
  }
});

test('redacts pairing URIs, hex secrets, addresses and long tokens from text', () => {
  const secret = 'a'.repeat(64);
  const text = sanitizeDiagnosticText(
    `failed wc:${secret}@2?relay-protocol=irn&symKey=${secret} addr TZGYYyLtqn29dxtGqpN2xxPQRkuDJjNFrg tok ${'Z'.repeat(50)}`,
  );
  assert.ok(!text.includes(secret));
  assert.ok(!text.includes('TZGYY'));
  assert.ok(!/Z{40}/.test(text));
  assert.ok(text.length <= 160);
});

test('report keeps unobserved checks UNKNOWN, never PASS, and keeps every gate false', () => {
  const failure = classifyWalletConnectFailure(Error('something odd'));
  const report = buildWalletConnectDiagnosticReport({
    outcome: 'FAILED',
    failure,
    config: {enabled: true, projectId: 'b'.repeat(32), relayUrl: 'wss://relay.walletconnect.org', sdk: {ready: true}},
    stages: {sdkLoaded: true, adapterCreated: true},
    error: Error(`boom wc:${'c'.repeat(64)}@2?x=1`),
    generatedAt: '2026-12-16T00:00:00.000Z',
    client: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit Safari/604.1',
  });
  assert.equal(report.checks.D03_modal, 'UNKNOWN');
  assert.equal(report.checks.D04_appSwitch, 'UNKNOWN');
  assert.equal(report.checks.D06_approval, 'UNKNOWN');
  assert.equal(report.checks.D07_session, 'UNKNOWN');
  assert.equal(report.checks.D08_account, 'UNKNOWN');
  assert.equal(report.checks.D02_relay.handshake, 'UNKNOWN');
  assert.equal(report.config.remoteVerified, 'UNKNOWN');
  assert.equal(report.config.projectIdFormat, 'VALID_FORMAT');
  assert.equal(report.instance.id, 'UNKNOWN');
  assert.deepEqual(report.client, {ios: true, safari: true, imTokenBrowser: false});
  assert.ok(Object.values(report.gates).every(value => value === false));
  const json = JSON.stringify(report);
  assert.ok(!json.includes('b'.repeat(32)), 'project id must not be in the report');
  assert.ok(!json.includes('c'.repeat(64)), 'pairing secret must not be in the report');
});

test('report separates observed page-hidden from not observed and records instance identity', () => {
  const hidden = buildWalletConnectDiagnosticReport({visibility: {hiddenObserved: true, visibleAfterHiddenObserved: true}});
  assert.equal(hidden.checks.D04_appSwitch, 'OBSERVED');
  assert.equal(hidden.checks.D09_pageResume.visibleAfterHiddenObserved, 'OBSERVED');
  const none = buildWalletConnectDiagnosticReport({visibility: {hiddenObserved: false}});
  assert.equal(none.checks.D04_appSwitch, 'NOT_OBSERVED');
  const withInstance = buildWalletConnectDiagnosticReport({
    config: {enabled: true, projectId: 'd'.repeat(32), instance: {pid: 8836, startedAt: '2026-12-16T00:00:00.000Z'}},
  });
  assert.deepEqual(withInstance.instance.id, {pid: 8836, startedAt: '2026-12-16T00:00:00.000Z'});
});

test('connected outcome reports approval and session without exposing an address', () => {
  const report = buildWalletConnectDiagnosticReport({
    outcome: 'CONNECTED',
    session: {status: 'CONNECTED', hasAddress: true, approvalChain: 'tron:0x2b6653dc'},
  });
  assert.equal(report.checks.D06_approval, 'SESSION_APPROVED');
  assert.equal(report.checks.D07_session, 'CONNECTED');
  assert.equal(report.checks.D08_account, 'PRESENT');
  assert.equal(report.checks.D05_networkDeclared.sessionApprovedChain, 'tron:0x2b6653dc');
  assert.equal(report.failure, null);
  assert.equal(report.gates.PRODUCTION_E2E_SUCCESS, false);
});

test('report carries the dynamic network verdict without addresses and never grants Owner workflow', () => {
  const unknown = buildWalletConnectDiagnosticReport({network: 'Nile', networkStatus: resolveNetworkStatus({requested: 'Nile'})});
  assert.equal(unknown.checks.D05_networkDeclared.requestedCaip2, 'tron:0xcd8690dc');
  assert.equal(unknown.networkIntegration.status, 'UNKNOWN');
  assert.deepEqual(unknown.networkIntegration.allowed, []);
  assert.equal(unknown.networkIntegration.adapterExposesSessionChain, false);
  assert.equal(unknown.networkIntegration.ownerWorkflowGranted, false);

  const mismatch = buildWalletConnectDiagnosticReport({
    network: 'Mainnet',
    networkStatus: resolveNetworkStatus({requested: 'Mainnet', session: {chainId: 'tron:0xcd8690dc'}}),
  });
  assert.equal(mismatch.networkIntegration.status, 'NETWORK_MISMATCH');
  assert.deepEqual(mismatch.networkIntegration.observed, [{chainId: '0xcd8690dc', network: 'Nile'}]);

  const unsupported = buildWalletConnectDiagnosticReport({network: 'Devnet'});
  assert.equal(unsupported.checks.D05_networkDeclared.requestedCaip2, 'UNKNOWN');
  assert.equal(unsupported.networkIntegration.requested, null);
  assert.equal(unsupported.networkIntegration.status, 'UNKNOWN');
});

test('recorder stores offsets and sanitised names only, capped in size', () => {
  let tick = 1000;
  const recorder = createDiagnosticRecorder(() => (tick += 5));
  recorder.mark('config_fetched');
  recorder.mark('failure', `wc:${'e'.repeat(64)}@2?k=1`);
  const events = recorder.events();
  assert.equal(events[0].name, 'config_fetched');
  assert.ok(events[0].t >= 0);
  assert.ok(!JSON.stringify(events).includes('e'.repeat(64)));
  for (let i = 0; i < 100; i += 1) recorder.mark('x');
  assert.ok(recorder.events().length <= 40);
});
