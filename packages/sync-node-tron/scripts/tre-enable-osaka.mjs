// Enables TVM Prague (proposal 95, TIP-2935) and Osaka (proposal 96: TIP-7951 P256VERIFY, TIP-7939/7823/7883/854)
// on a local TRE the way Nile and mainnet did it: a committee proposal approved by the witnesses and enacted at
// the next maintenance. TRE 2.0's FullNode.jar implements both, but its config parser does not read
// `committee.allowTvmPrague` / `committee.allowTvmOsaka`, so `preapprove` cannot switch them on.
//
// The single TRE witness is the image's public development key (private key 1, TMVQGm1q…); the script refuses
// to run unless `listwitnesses` shows exactly that witness. Loopback, private chains only.
// After activation it checks P256VERIFY at 0x100 with the Wycheproof vector OpenZeppelin uses as its probe.
//
//   node scripts/tre-enable-osaka.mjs [--host http://127.0.0.1:9091]
import { createRequire } from 'node:module';
import { PUBLIC_CHAIN_IDS, assertLoopbackHost, chainIdFromGenesisBlockId, parseTreAccounts } from './tre-core.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');

export const PROPOSAL_ALLOW_TVM_PRAGUE = 95;
export const PROPOSAL_ALLOW_TVM_OSAKA = 96;
/** tronbox/tre development witness: publicly known key 1 baked into the image's fullnode.conf. */
const TRE_WITNESS_KEY = '0'.repeat(63) + '1';
const MAX_WAIT_MS = 15 * 60 * 1000;

/** Wycheproof ecdsa_secp256r1_sha256_p1363 small r/s vector (OpenZeppelin P256._tryVerifyNative probe). */
export const WYCHEPROOF_P256 = Object.freeze({
  h: 'bb5a52f42f9c9261ed4361f59422a1e30036e7c32b270c8807a419feca605023',
  r: '0000000000000000000000000000000000000000000000000000000000000005',
  s: '0000000000000000000000000000000000000000000000000000000000000001',
  qx: 'a71af64de5126a4a4e02b7922d66ce9415ce88a4c9d25514d91082c8725ac957',
  qy: '5d47723c8fbe580bb369fec9c2665d8e30a435b9932645482e7c9f11e872296b',
});

/**
 * Creation code that copies the 160-byte P256VERIFY input appended to it, STATICCALLs 0x100 and returns the
 * precompile's return data as the runtime code. Simulated with triggerconstantcontract (no contract address),
 * because TRON nodes reject eth_call to a precompile address ("Smart contract is not exist").
 */
export function p256ProbeInitCode({ h, r, s, qx, qy }) {
  const prefix = '60a0601f600039' + '6020600060a060006101005afa50' + '3d600060003e' + '3d6000f3';
  if (prefix.length / 2 !== 0x1f) throw Error('probe prefix length changed');
  return prefix + h + r + s + qx + qy;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const argv = process.argv.slice(2);
  let host = 'http://127.0.0.1:9091';
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--host' && argv[i + 1]) host = argv[(i += 1)];
    else throw Error('Unknown argument ' + argv[i]);
  }
  host = assertLoopbackHost(host);

  const post = async (p, body) => {
    const r = await fetch(`${host}/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw Error(`${p} HTTP ${r.status}`);
    return r.json();
  };
  const check = (name, pass, detail = null) => {
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
    if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
  };
  // java-tron JSON omits zero values, so a parameter that is present but 0 has no `value`.
  const params = async () => {
    const list = (await post('wallet/getchainparameters')).chainParameter ?? [];
    const get = (k) => {
      const p = list.find((x) => x.key === k);
      return p ? Number(p.value ?? 0) : null;
    };
    return { prague: get('getAllowTvmPrague'), osaka: get('getAllowTvmOsaka'), shanghai: get('getAllowTvmShangHai') };
  };
  const mine = async () => {
    const r = await post('tre', { jsonrpc: '2.0', id: 1, method: 'tre_mine', params: [] });
    if (r?.error) throw Error('tre_mine failed: ' + r.error.message);
  };

  const genesis = await post('wallet/getblockbynum', { num: 0 });
  const chainId = chainIdFromGenesisBlockId(genesis?.blockID);
  check('private TRE chain (not mainnet / Nile / Shasta)', chainId !== null && !PUBLIC_CHAIN_IDS[chainId], `chainId ${chainId}`);
  const nodeInfo = await (await fetch(`${host}/wallet/getnodeinfo`)).json();
  console.log(`node  java-tron ${nodeInfo?.configNodeInfo?.codeVersion ?? '?'}`);

  let p = await params();
  check('node knows getAllowTvmPrague / getAllowTvmOsaka (FullNode.jar ≥ GreatVoyage-v4.8.2)', p.prague !== null && p.osaka !== null);
  check('Shanghai already enacted (prerequisite of Prague)', p.shanghai === 1);

  if (p.prague === 1 && p.osaka === 1) {
    console.log('note  Prague and Osaka already enacted; skipping the proposal');
  } else {
    const witnesses = ((await post('wallet/listwitnesses')).witnesses ?? []).map((w) => TronWeb.address.fromHex(w.address));
    const witnessAddress = TronWeb.address.fromPrivateKey(TRE_WITNESS_KEY);
    check('the only witness is the TRE development witness', witnesses.length === 1 && witnesses[0] === witnessAddress, witnesses.join(', '));
    const tw = new TronWeb({ fullHost: host, privateKey: TRE_WITNESS_KEY });

    const wanted = [];
    if (p.prague !== 1) wanted.push({ key: PROPOSAL_ALLOW_TVM_PRAGUE, value: 1 });
    if (p.osaka !== 1) wanted.push({ key: PROPOSAL_ALLOW_TVM_OSAKA, value: 1 });
    const open = ((await post('wallet/listproposals')).proposals ?? []).find(
      (x) => x.state === 'PENDING' || x.state === undefined,
    );
    let proposalId = open?.proposal_id ?? null;
    if (proposalId !== null) {
      console.log(`note  reusing pending proposal #${proposalId}; not creating another`);
    } else {
      const created = await tw.transactionBuilder.createProposal(wanted, witnessAddress);
      const sent = await tw.trx.sendRawTransaction(await tw.trx.sign(created));
      check('ProposalCreate accepted by the node', sent?.result === true, sent?.code ? `${sent.code} ${Buffer.from(sent.message ?? '', 'hex').toString()}` : created.txID);
      await mine();
      for (let i = 0; i < 10 && proposalId === null; i += 1) {
        const mineList = (await post('wallet/listproposals')).proposals ?? [];
        proposalId = mineList.map((x) => x.proposal_id ?? 0).sort((a, b) => b - a)[0] ?? null;
        if (proposalId === null) await sleep(1000);
      }
      check('proposal recorded on chain', proposalId !== null, `#${proposalId} ${wanted.map((w) => `${w.key}=${w.value}`).join(', ')}`);
    }

    const proposal = await post('wallet/getproposalbyid', { id: proposalId });
    const approvals = (proposal.approvals ?? []).map((a) => TronWeb.address.fromHex(a));
    if (!approvals.includes(witnessAddress)) {
      const approve = await tw.transactionBuilder.voteProposal(proposalId, true, witnessAddress);
      const sent = await tw.trx.sendRawTransaction(await tw.trx.sign(approve));
      check('ProposalApprove accepted by the node', sent?.result === true, sent?.code ? `${sent.code} ${Buffer.from(sent.message ?? '', 'hex').toString()}` : approve.txID);
      await mine();
    }
    const expiration = Number((await post('wallet/getproposalbyid', { id: proposalId })).expiration_time ?? 0);
    console.log(`wait  proposal #${proposalId} expires at ${new Date(expiration).toISOString()}; enacted at the following maintenance (TRE: 5 min each)`);

    const deadline = Date.now() + MAX_WAIT_MS;
    for (;;) {
      p = await params();
      if (p.prague === 1 && p.osaka === 1) break;
      if (Date.now() > deadline) {
        const state = (await post('wallet/getproposalbyid', { id: proposalId })).state ?? 'PENDING';
        throw Error(`Prague/Osaka not enacted after ${MAX_WAIT_MS / 60000} min (proposal state ${state}); check the chain before proposing again`);
      }
      await sleep(3000);
      await mine();
    }
    const finalState = (await post('wallet/getproposalbyid', { id: proposalId })).state;
    check(`proposal #${proposalId} APPROVED`, finalState === 'APPROVED', finalState);
  }
  check('getAllowTvmPrague = 1 and getAllowTvmOsaka = 1', p.prague === 1 && p.osaka === 1);

  // Any funded account can simulate; the witness may hold no TRX, so use the first TRE test account address.
  const accounts = parseTreAccounts(await (await fetch(`${host}/admin/accounts-json`)).json(), (k) => TronWeb.address.fromPrivateKey(k));
  if (!accounts?.length) throw Error('Unrecognized /admin/accounts-json shape');
  const owner = TronWeb.address.toHex(accounts[0].address).toLowerCase();
  const simulateCreate = async (vector) => {
    const r = await post('wallet/triggerconstantcontract', { owner_address: owner, data: p256ProbeInitCode(vector), visible: false });
    const ok = r?.result?.result === true && r?.transaction?.ret?.[0]?.ret !== 'FAILED';
    return { ok, out: r?.constant_result?.[0] ?? '', energy: r?.energy_used ?? null };
  };
  const valid = await simulateCreate(WYCHEPROOF_P256);
  check('P256VERIFY(0x100) accepts the Wycheproof vector', valid.ok && valid.out === '0'.repeat(63) + '1', `energy ${valid.energy}`);
  const tampered = await simulateCreate({ ...WYCHEPROOF_P256, s: '0'.repeat(63) + '2' });
  check('P256VERIFY(0x100) returns empty for a tampered signature', tampered.ok && tampered.out === '', `energy ${tampered.energy}`);
  console.log('\nTRE OSAKA PASS');
}

if (process.argv[1]?.endsWith('tre-enable-osaka.mjs')) {
  main().catch((e) => {
    console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
    process.exitCode = 1;
  });
}
