import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { AGENT_BIND } from '../scripts/agent-bind-core.mjs';
import {
  assessFirstBindSuccess,
  assessHistoricalBindSuccess,
  bindingAlreadyMatches,
  bindingStateAllowsFirstBind,
  bindSubmitPhase,
  findControllerSet,
  parseSignedBindExport,
} from '../scripts/agent-bind-submit-core.mjs';
import { deriveOwnerHex41, base58FromHex41 } from '../scripts/local-wallet-keyfile.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { utils, TronWeb } = require('tronweb');

const NOW = 1_700_000_000_000;
const KEY = '11'.repeat(32);
const OWNER = deriveOwnerHex41(KEY);
// Production pins use the real A; synthetic tests use a scope that matches the synthetic key.
const scope = {
  ...AGENT_BIND,
  ownerHex41: OWNER,
  owner: base58FromHex41(OWNER),
};

function encode(t) {
  const p = utils.transaction.txJsonToPb(t);
  t.raw_data_hex = utils.transaction.txPbToRawDataHex(p).toLowerCase();
  t.txID = ethers.sha256('0x' + t.raw_data_hex).slice(2);
  return t;
}

function unsignedTx(review = scope) {
  return encode({
    visible: false,
    raw_data: {
      contract: [{
        parameter: {
          value: {
            owner_address: review.ownerHex41,
            contract_address: review.registryHex41,
            data: review.calldata.slice(2),
          },
          type_url: 'type.googleapis.com/protocol.TriggerSmartContract',
        },
        type: 'TriggerSmartContract',
      }],
      ref_block_bytes: '0001',
      ref_block_hash: '11'.repeat(8),
      expiration: NOW + 120_000,
      timestamp: NOW,
      fee_limit: 50_000_000,
    },
  });
}

const REG = new ethers.Interface([
  'event ControllerSet(address indexed owner, address indexed controller, uint64 epoch)',
]);

const controllerSetLog = ({
  registryHex41 = AGENT_BIND.registryHex41,
  owner = '0x' + AGENT_BIND.ownerHex41.slice(2),
  controller = '0x' + AGENT_BIND.controllerHex41.slice(2),
  epoch = 1n,
} = {}) => {
  const enc = REG.encodeEventLog(REG.getEvent('ControllerSet'), [owner, controller, epoch]);
  return {
    address: registryHex41.slice(2),
    topics: enc.topics.map((t) => t.slice(2)),
    data: enc.data.slice(2),
  };
};

test('should parse page export and bare signed tx; refuse broadcast/grant claims and mismatched txID', async () => {
  const tw = new TronWeb({ fullHost: 'http://127.0.0.1:1' });
  const signed = await tw.trx.sign(structuredClone(unsignedTx()), KEY);
  const page = parseSignedBindExport({
    signedTransaction: signed,
    txID: signed.txID,
    source: 'KEYVAULT',
    broadcast: false,
    grant: false,
  }, { scope });
  assert.equal(page.exportShape, 'page');
  assert.equal(page.txID, signed.txID);
  assert.equal(page.source, 'KEYVAULT');

  const bare = parseSignedBindExport(signed, { scope });
  assert.equal(bare.exportShape, 'bare');
  assert.equal(bare.txID, signed.txID);

  assert.throws(() => parseSignedBindExport({ signedTransaction: signed, txID: 'aa'.repeat(32), broadcast: false, grant: false }), /txID/);
  assert.throws(() => parseSignedBindExport({ signedTransaction: signed, txID: signed.txID, broadcast: true, grant: false }), /broadcast:true/);
  assert.throws(() => parseSignedBindExport({ signedTransaction: signed, txID: signed.txID, broadcast: false, grant: true }), /grant:true/);
  assert.throws(() => parseSignedBindExport({ raw_data: signed.raw_data, txID: signed.txID }), /expected page export|bare signed/);
});

test('should treat only controller=0 and epoch=0 as first-bind-ready; matching TUXU+epoch≥1 means already bound', () => {
  assert.equal(bindingStateAllowsFirstBind({ controllerEvm: ethers.ZeroAddress, epoch: 0n }), true);
  assert.equal(bindingStateAllowsFirstBind({ controllerEvm: '0x' + AGENT_BIND.controllerHex41.slice(2), epoch: 0n }), false);
  assert.equal(bindingStateAllowsFirstBind({ controllerEvm: ethers.ZeroAddress, epoch: 1n }), false);

  assert.equal(bindingAlreadyMatches({
    controllerEvm: '0x' + AGENT_BIND.controllerHex41.slice(2),
    epoch: 1n,
  }), true);
  assert.equal(bindingAlreadyMatches({
    controllerEvm: '0x' + AGENT_BIND.controllerHex41.slice(2),
    epoch: 0n,
  }), false);
  assert.equal(bindingAlreadyMatches({ controllerEvm: ethers.ZeroAddress, epoch: 1n }), false);
});

test('should find ControllerSet only from the registry for the reviewed owner and controller', () => {
  const ownerEvm = '0x' + AGENT_BIND.ownerHex41.slice(2);
  const controllerEvm = '0x' + AGENT_BIND.controllerHex41.slice(2);
  assert.deepEqual(
    findControllerSet({
      REG,
      logs: [controllerSetLog({ epoch: 1n })],
      registryHex41: AGENT_BIND.registryHex41,
      ownerEvm,
      controllerEvm,
    }),
    { epoch: '1' },
  );
  assert.equal(findControllerSet({
    REG,
    logs: [controllerSetLog({ registryHex41: '41' + 'aa'.repeat(20) })],
    registryHex41: AGENT_BIND.registryHex41,
    ownerEvm,
    controllerEvm,
  }), null);
  assert.equal(findControllerSet({
    REG,
    logs: [controllerSetLog({ owner: '0x' + '11'.repeat(20) })],
    registryHex41: AGENT_BIND.registryHex41,
    ownerEvm,
    controllerEvm,
  }), null);
  assert.equal(findControllerSet({
    REG,
    logs: [controllerSetLog({ controller: '0x' + '22'.repeat(20) })],
    registryHex41: AGENT_BIND.registryHex41,
    ownerEvm,
    controllerEvm,
  }), null);
  assert.equal(findControllerSet({
    REG, logs: [], registryHex41: AGENT_BIND.registryHex41, ownerEvm, controllerEvm,
  }), null);
});

test('should keep production AGENT_BIND pins on the real A / Registry / TUXU / 50 TRX calldata', () => {
  assert.equal(AGENT_BIND.owner, 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd');
  assert.equal(AGENT_BIND.registry, 'TEk9HK1ReJvrNFwgW99HpfQzdqwFSdgJH6');
  assert.equal(AGENT_BIND.controller, 'TUXUArRLY23dU73W2MGoDDjzDwceAcTTzK');
  assert.equal(AGENT_BIND.calldataHash, '0x79809b0f74e6c712ce63c24bd93c27ade678ad263a86cd01cde0fda19153dd80');
  assert.equal(AGENT_BIND.feeLimitSun, 50_000_000);
});

test('should resume recorded txID before requiring signed-export freshness (pending/unknown/SUCCESS)', () => {
  const state = { txID: 'ab'.repeat(32), expiration: NOW + 120_000 };
  // Past the ~3 minute signing window: freshness would fail, but resume must still win.
  const afterExpiry = NOW + 200_000;
  for (const status of ['PENDING', 'UNKNOWN', 'SUCCESS', 'FAILED']) {
    const { phase, decision } = bindSubmitPhase({ state, status, nowMs: afterExpiry });
    assert.equal(phase, 'resume', status);
    assert.notEqual(decision.action, 'rebuild', status);
  }
  const dead = bindSubmitPhase({
    state: { txID: state.txID, expiration: NOW },
    status: 'NOT_FOUND',
    nowMs: NOW + 60_001,
  });
  assert.equal(dead.phase, 'new-submit');
  assert.equal(dead.decision.action, 'rebuild');
  assert.equal(bindSubmitPhase({ state: null, status: 'NOT_FOUND', nowMs: afterExpiry }).phase, 'new-submit');
});

test('should require first-bind ControllerSet epoch=1; reject epoch=2 false positive; historical records live epoch separately', () => {
  const ok = assessFirstBindSuccess({ eventEpoch: '1', onChainEpoch: 1n, controllerMatches: true });
  assert.equal(ok.ok, true);
  assert.equal(ok.firstBind, true);

  const forged = assessFirstBindSuccess({ eventEpoch: '2', onChainEpoch: 2n, controllerMatches: true });
  assert.equal(forged.ok, false);
  assert.match(forged.reason, /must be 1/);

  const mismatch = assessFirstBindSuccess({ eventEpoch: '1', onChainEpoch: 2n, controllerMatches: true });
  assert.equal(mismatch.ok, false);

  const hist = assessHistoricalBindSuccess({ eventEpoch: '1', onChainEpoch: 3n, controllerMatches: true });
  assert.equal(hist.ok, true);
  assert.equal(hist.firstBind, false);
  assert.equal(hist.eventEpoch, '1');
  assert.equal(hist.epochOf, '3');
});

test('submitter source must not read dotenv files or private keys; resumes state before freshness', () => {
  const src = fs.readFileSync(new URL('../scripts/nile-agent-bind-submit.mjs', import.meta.url), 'utf8');
  assert.equal(src.includes('readEnvValue'), false);
  assert.equal(src.includes('NILE_DEPLOYER_PRIVATE_KEY'), false);
  assert.equal(src.includes('fromPrivateKey'), false);
  assert.equal(/\bprivateKey\s*:/.test(src), false);
  assert.equal(/readFileSync\([^)]*\.env/.test(src), false);
  assert.equal(/path\.(?:join|resolve)\([^)]*['"]\.env['"]/.test(src), false);
  assert.match(src, /optionalTrongridHeaders/);
  assert.match(src, /process\.env\.TRONGRID_API_KEY/);
  assert.match(src, /resumeRecordedState/);
  assert.match(src, /assessFirstBindSuccess/);
  assert.match(src, /pre-broadcast re-check/);
  // inspectAgentBind (freshness) must not appear before resumeRecordedState in underLock.
  const under = src.slice(src.indexOf('async function underLock'));
  assert.ok(under.indexOf('resumeRecordedState') < under.indexOf('inspectAgentBind'));
});
