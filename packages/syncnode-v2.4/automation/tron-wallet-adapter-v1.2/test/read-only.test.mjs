import assert from 'node:assert/strict';
import test from 'node:test';
import {assessConnection, connectionMessage, networks, readPublicAccount} from '../src/read-only.mjs';

const address = 'fixture';
const profile = networks.Nile;
const hex = value => value;
const validGenesis = () => ({blockID: '0'.repeat(56) + profile.chain.slice(2)});
const input = {connected: true, address, selectedNetwork: 'Nile', walletNetwork: {chainId: networks.Nile.chain}};

test('connection requires a valid address and exact current network', () => {
  const validate = value => value === address;
  assert.equal(assessConnection(input, validate), 'verified');
  assert.equal(assessConnection({...input, selectedNetwork: 'Mainnet'}, validate), 'network-mismatch');
  assert.equal(assessConnection({...input, walletNetwork: undefined}, validate), 'network-unconfirmed');
  assert.equal(assessConnection({...input, connected: false}, validate), 'disconnected');
  assert.equal(assessConnection({...input, address: 'bad'}, validate), 'invalid-account');
});

test('RPC network and account are verified before displaying balances', async () => {
  const rpc = {getBlockByNumber: validGenesis, getAccount: () => ({address, balance: '9007199254740993123'})};
  assert.deepEqual(await readPublicAccount({rpc, profile, address, toHex: hex}), {active: true, trx: '9007199254740.993123', sun: '9007199254740993123'});
  await assert.rejects(readPublicAccount({rpc, profile: networks.Mainnet, address, toHex: hex}), /RPC 网络/);
  await assert.rejects(readPublicAccount({rpc: {...rpc, getAccount: () => ({address: 'other'})}, profile, address, toHex: hex}), /账户.*不一致/);
  await assert.rejects(readPublicAccount({rpc: {...rpc, getAccount: () => ({address, balance: Number.MAX_SAFE_INTEGER + 1})}, profile, address, toHex: hex}), /余额精度/);
  assert.deepEqual(await readPublicAccount({rpc: {...rpc, getAccount: () => ({})}, profile, address, toHex: hex}), {active: false, trx: '0', sun: '0'});
});

test('maps rejection without exposing wallet error details or pairing links', () => {
  assert.match(connectionMessage({code: 4001}), /拒绝/);
  assert.match(connectionMessage({name: 'WalletConnectionError', message: 'The user rejected connection.'}), /拒绝/);
  assert.match(connectionMessage({error: {code: 4001}}), /拒绝/);
  assert.match(connectionMessage({cause: {code: 5100}}), /不支持/);
  assert.doesNotMatch(connectionMessage({message: 'wc:private'}), /private/);
});
