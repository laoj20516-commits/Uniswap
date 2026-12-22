import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { inspectSession } from '../permission-inspector.mjs';
import { createWalletConnectPairService } from '../walletconnect-server-pair.mjs';

const nile = 'tron:0xcd8690dc';
const main = 'tron:0x2b6653dc';
const owner = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const other = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
const options = {chain:nile, address:owner, now:100000};

test('approved scopes remain separate by exact chain and account', () => {
  const session = {expiry:101, namespaces:{
    tron:{accounts:[main + ':' + owner, nile + ':' + other], methods:['tron_signTransaction'], events:['chainChanged']},
    [nile]:{accounts:[nile + ':' + owner], methods:['tron_signMessage'], events:['accountsChanged']},
  }};
  const result = inspectSession(session, options);
  assert.equal(result.valid,true);
  assert.deepEqual(result.scope, {chain:nile,address:owner,methods:['tron_signMessage'],events:['accountsChanged']});
  assert.equal(result.scopes.length,3);
  assert.equal(inspectSession(session,{...options, chain:main}).valid,true);
  assert.equal(inspectSession(session,{...options, address:'invalid'}).valid,false);
});

test('invalid, expired and mismatched approvals fail closed', () => {
  const record = {accounts:[nile+':'+owner], methods:[], events:[]};
  for (const session of [
    {namespaces:{tron:record}},
    {expiry:100,namespaces:{tron:record}},
    {expiry:101,namespaces:{eip155:record}},
    {expiry:101,namespaces:{[main]:record}},
    {expiry:101,namespaces:{tron:{...record,accounts:[nile+':not-an-address']}}},
    {expiry:101,namespaces:{tron:{...record,chains:[main]}}},
    {expiry:101,namespaces:{tron:{...record,methods:'tron_signTransaction'}}},
  ]) assert.equal(inspectSession(session, options).valid,false);
});

test('SDK updates and revocation change capabilities; raw identifiers stay private', async () => {
  let time=100000, requests=0;
  let stored = {topic:'private-fixture-topic', expiry:160, namespaces:{tron:{
    accounts:[nile+':'+owner], methods:['tron_signMessage'], events:['accountsChanged'],
  }}};
  const client = new EventEmitter();
  client.session = {get: () => stored};
  client.request = async () => { requests++; throw Error('unexpected fixture request'); };
  const pairs = createWalletConnectPairService({
    origin:'https://localhost:8785', now:()=>time,
    connect:async()=>({uri:'wc:synthetic@2?relay-protocol=irn', client, approval:async()=>stored}),
  });
  const {pairId} = await pairs.createPair();
  const pair = pairs.getPair(pairId);
  await pair.approvalPromise;
  const read = () => pairs.publicStatus(pair);
  assert.equal(read().permissions.requestMessageSignature,true);
  assert.equal(read().permissions.requestTransactionSignature,false);
  assert.equal(read().sessionApproval.independentSigningVerified,false);
  assert.equal(read().sessionApproval.sandboxAccess,false);
  assert.doesNotMatch(JSON.stringify(read()), /private-fixture-topic|symKey|wc:synthetic/);
  client.emit('session_update', {topic:stored.topic,params:{namespaces:{tron:{methods:['tron_signTransaction']}}}});
  assert.equal(read().permissions.requestTransactionSignature,false);
  stored = {...stored, namespaces:{tron:{accounts:[nile+':'+owner],methods:[],events:[]}}};
  client.emit('session_update', {topic:stored.topic});
  assert.equal(read().permissions.requestMessageSignature,false);
  await assert.rejects(pairs.signMessage(pairId,'synthetic'),{code:'WALLETCONNECT_METHOD_NOT_APPROVED'});
  assert.equal(requests,0);
  stored = {...stored,expiry:180};
  client.emit('session_extend', {topic:stored.topic});
  assert.equal(read().sessionApproval.expiresAt,180000);
  time=180000;
  assert.equal(read().status,'disconnected');
  time=179000;
  client.emit('session_delete', {topic:stored.topic});
  assert.equal(read().sessionApproval,null);
  assert.equal(read().status,'disconnected');
  await pairs.closePair(pairId);
});

