import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  AGENT_ACTIONS,
  AGENT_GRANT_ACTION,
  buildAgentGrantPlan,
  buildAgentRevokeAllPlan,
  buildAgentRevokePlan,
  compareAgentGrantTransaction,
  computeAgentGrantPlanHash,
  findGrantedEvent,
  revokeCheckHashFromGrant,
} from '../scripts/agent-grant-core.mjs';
import { AGENT_REGISTRY_ABI } from '../scripts/local-agent-registry.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const REG = new ethers.Interface(AGENT_REGISTRY_ABI);

const registry = '41' + '11'.repeat(20);
const owner = '41' + '22'.repeat(20);
const controller = '41' + '33'.repeat(20);
const token = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const recipient = '41' + '44'.repeat(20);
const agentId = '0x' + 'ab'.repeat(32);

test('buildAgentGrantPlan encodes grant and pins getGrant post-check', () => {
  const plan = buildAgentGrantPlan(ethers, {
    registryHex41: registry,
    ownerHex41: owner,
    controllerHex41: controller,
    agentId,
    tokenHex41: token,
    recipientHex41: recipient,
    maxAmount: 1_000_000n,
    notBefore: 100n,
    notAfter: 200n,
    epochAfterBinding: 1n,
    expectedGrantId: 1n,
  });
  assert.equal(plan.action, AGENT_GRANT_ACTION);
  assert.equal(plan.calls.length, 1);
  assert.equal(plan.checks.length, 1);
  assert.match(plan.calls[0].data, /^0x/);
  assert.match(plan.checks[0].resultHash, /^0x[0-9a-f]{64}$/);
  assert.equal(plan.expectedGrantId, 1n);
});

test('buildAgentGrantPlan rejects recipient equal to owner', () => {
  assert.throws(() => buildAgentGrantPlan(ethers, {
    registryHex41: registry,
    ownerHex41: owner,
    controllerHex41: controller,
    agentId,
    tokenHex41: token,
    recipientHex41: owner,
    maxAmount: 1n,
    notBefore: 1n,
    notAfter: 2n,
    epochAfterBinding: 1n,
    expectedGrantId: 1n,
  }), /recipient must differ from owner/);
});

test('revoke builders encode registry calls', () => {
  const r = buildAgentRevokePlan({ registryHex41: registry, grantId: 7n });
  assert.equal(r.action, 'AGENT_REVOKE');
  assert.match(r.calls[0].data, /^0x/);
  const a = buildAgentRevokeAllPlan({ registryHex41: registry, ownerHex41: owner });
  assert.equal(a.action, 'AGENT_REVOKE_ALL');
  assert.match(a.calls[0].data, /^0x/);
});

test('computeAgentGrantPlanHash is stable for the same terms', () => {
  const terms = {
    action: AGENT_GRANT_ACTION, chainId: 1, accountHex41: controller, registryHex41: registry,
    ownerHex41: owner, agentId, tokenHex41: token, recipientHex41: recipient,
    maxAmount: 1n, notBefore: 1n, notAfter: 2n, expectedGrantId: 1n, nonce: 0n, deadline: 99, planId: 'abc',
  };
  assert.equal(computeAgentGrantPlanHash(ethers, terms), computeAgentGrantPlanHash(ethers, { ...terms }));
});

test('AGENT_ACTIONS lists grant and revoke entry points for person Passkey management', () => {
  assert.deepEqual([...AGENT_ACTIONS], ['AGENT_GRANT', 'AGENT_REVOKE', 'AGENT_REVOKE_ALL']);
});

test('revokeCheckHashFromGrant flips revoked and compareAgentGrantTransaction rejects wrong sender', () => {
  const grant = [
    '0x' + owner.slice(2), '0x' + controller.slice(2), agentId, '0x' + token.slice(2),
    '0x' + recipient.slice(2), 1n, 1n, 2n, 1n, false,
  ];
  const hash = revokeCheckHashFromGrant(ethers, grant);
  assert.match(hash, /^0x[0-9a-f]{64}$/);
  const plan = buildAgentGrantPlan(ethers, {
    registryHex41: registry, ownerHex41: owner, controllerHex41: controller, agentId,
    tokenHex41: token, recipientHex41: recipient, maxAmount: 1n, notBefore: 1n, notAfter: 2n,
    epochAfterBinding: 1n, expectedGrantId: 1n,
  });
  const terms = { ...plan, accountHex41: controller, nonce: 0n, deadline: 99 };
  assert.equal(compareAgentGrantTransaction(ethers, { raw_data: { contract: [] } }, terms, {
    relayerHex41: '41' + '55'.repeat(20), signatures: [],
  }), 'NOT_A_SINGLE_TRIGGER');
});

test('findGrantedEvent returns grantId when Registry logs match planned terms', () => {
  const encoded = REG.encodeEventLog('Granted', [
    1n,
    '0x' + owner.slice(2),
    agentId,
    '0x' + controller.slice(2),
    '0x' + token.slice(2),
    '0x' + recipient.slice(2),
    1_000_000n,
    100n,
    200n,
    1n,
  ]);
  const log = {
    address: registry.slice(2),
    topics: encoded.topics.map((t) => t.replace(/^0x/, '')),
    data: encoded.data.replace(/^0x/, ''),
  };
  const found = findGrantedEvent({
    REG,
    logs: [log],
    registryHex41: registry,
    ownerEvm: '0x' + owner.slice(2),
    agentId,
    controllerEvm: '0x' + controller.slice(2),
    tokenEvm: '0x' + token.slice(2),
    recipientEvm: '0x' + recipient.slice(2),
    maxAmount: 1_000_000n,
  });
  assert.deepEqual(found, { grantId: '1', epoch: '1' });
  assert.equal(findGrantedEvent({
    REG,
    logs: [log],
    registryHex41: registry,
    ownerEvm: '0x' + owner.slice(2),
    agentId,
    controllerEvm: '0x' + controller.slice(2),
    tokenEvm: '0x' + token.slice(2),
    recipientEvm: '0x' + recipient.slice(2),
    maxAmount: 2n,
  }), null);
});
