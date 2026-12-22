import http from 'node:http';
import fs from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { NileTrialNode, TrialJournal, NileTransferTrial } from '../src/nile-transfer-trial.mjs';
import { SignatureStore } from '../src/signature-store.mjs';
import { NileRelay } from '../src/simulation-relay.mjs';
const ACCOUNT='TC9FRAgg9Mwq48pxFfZ5d3bsEfi1vH1Cc4';
const signatures = new SignatureStore(fileURLToPath(new URL('../cache/signatures/', import.meta.url)), {account:ACCOUNT});

const root=new URL('../',import.meta.url), port=8767, origin=`http://127.0.0.1:${port}`;
const token=randomBytes(32).toString('hex');
const journal=new TrialJournal(fileURLToPath(new URL('../cache/',import.meta.url)));
// The trial's own direct broadcast stays off; real submission exists only through the relay, and only with the flag.
const trial=new NileTransferTrial({node:new NileTrialNode(),journal,enableBroadcast:false,
  allowedAccount:ACCOUNT,allowedRecipient:ACCOUNT,planBudgetSun:200000000});
let relay=null;
try {
  if(process.argv.includes('--enable-nile-broadcast'))relay=new NileRelay({directory:fileURLToPath(new URL('../cache/relay/',import.meta.url)),
    node:new NileTrialNode(),enableRealBroadcast:true,allowedAccount:ACCOUNT});
} catch(error) {journal.close();throw error;}
const requireRelay=()=>{if(!relay)throw Error('REAL_BROADCAST_DISABLED: start the trial server with --enable-nile-broadcast');return relay;};
// The signed body never leaves the server through this view.
const relaySummary=txID=>{const e=relay?.status(txID);return e?{txID,state:e.state,attempts:e.attempts,signers:e.signers,confirmedAt:e.confirmedAt,
  dispatchedAt:e.dispatchedAt??null,lastError:e.lastError??null,receipt:e.receipt??null}:null;};
const view=()=>{const s=trial.status();return {...s,relayEnabled:relay!==null,relay:s.tx?.txID?relaySummary(s.tx.txID):null};};
const adapterManifest=JSON.parse(fs.readFileSync(new URL('tools/vendor/tronlink-adapter.manifest.json',root),'utf8'));
const adapterSha=createHash('sha256').update(fs.readFileSync(new URL(adapterManifest.file,root))).digest('hex');
if(adapterSha!==adapterManifest.sha256)throw Error('TronLinkAdapter bundle does not match its pinned SHA-256; run node tools/build-wallet-adapter-bundle.mjs');
const files={'/':'tools/nile-transfer-trial.html','/src/constants.mjs':'src/constants.mjs',
  '/tools/nile-capability-console.mjs':'tools/nile-capability-console.mjs','/vendor/tronlink-adapter.mjs':adapterManifest.file,
  ...Object.fromEntries(['catalog','capability-flow','discovery','events','inspect','network','registry','signers','trial-signing','fixed-evidence-flow','resource-proposal'].map(n=>[`/src/wallet/${n}.mjs`,`src/wallet/${n}.mjs`]))};
const reply=(res,status,body)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}).end(JSON.stringify(body));};
const server=http.createServer(async(req,res)=>{
  try {
    if(req.headers.host!==`127.0.0.1:${port}`)return reply(res,421,{error:'Unexpected host'});
    const url=new URL(req.url,origin);
    if(req.method==='GET'&&files[url.pathname]) {
      const file=files[url.pathname];const bytes=fs.readFileSync(new URL(file,root));
      if(file===adapterManifest.file&&createHash('sha256').update(bytes).digest('hex')!==adapterManifest.sha256)return reply(res,500,{error:'Adapter bundle changed since startup'});
      let body=bytes.toString('utf8');
      if(file.endsWith('.html'))body=body.replaceAll('__SESSION_TOKEN__',token);
      res.writeHead(200,{'content-type':file.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8','cache-control':'no-store',
        'x-content-type-options':'nosniff','content-security-policy':`default-src 'self'; script-src 'self' 'nonce-${token}'; style-src 'unsafe-inline'; connect-src 'self' https://nile.trongrid.io https://api.nileex.io; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`}).end(body);return;
    }
    if(req.headers['x-trial-token']!==token)return reply(res,403,{error:'Invalid local session'});
    if(req.method==='GET'&&url.pathname==='/api/state')return reply(res,200,view());
    if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return reply(res,403,{error:'Same-origin JSON only'});
    let text='';for await(const chunk of req){text+=chunk; if(Buffer.byteLength(text)>32768)throw Error('Request too large');}
    const data=JSON.parse(text);
    const routes={
      '/api/prepare':()=>trial.prepare(data),'/api/sign-intent':()=>trial.beginSign(data.confirmation),
      '/api/account':()=>trial.inspectAccount(data.account),
      '/api/signed':async()=>{const state=await trial.acceptSigned(data.tx);const signatureEvidence=signatures.verifyAndSave({kind:'transaction',tx:data.tx});return {...state,signatureEvidence};},
      '/api/broadcast':()=>{throw Error('REAL_BROADCAST_DISABLED: use the relay routes');},
      // Queue first, then mark the trial: a lost response is retried safely because the relay dedups by txID.
      '/api/relay-enqueue':async()=>{const r=requireRelay();const candidate=await trial.relayCandidate(data.confirmation);
        await r.enqueue(candidate);await trial.markRelayed(candidate.tx.txID);return view();},
      '/api/relay-dispatch':async()=>{const r=requireRelay();const s=trial.status();
        if(s.state!=='relayed'||s.tx.txID!==data.txID)throw Error('No relayed transaction with this txID');
        await r.dispatch(data.txID,data.confirmation);return view();},
      '/api/relay-reconcile':async()=>{const r=requireRelay();const s=trial.status();
        if(!s.tx?.txID||s.tx.txID!==data.txID)throw Error('No relayed transaction with this txID');
        await r.reconcile(data.txID);if(s.state==='relayed')await trial.reconcile();return view();},
      '/api/sign-failed':()=>trial.failSigning(data.txID,data.reason),
      '/api/reconcile':()=>trial.reconcile(),'/api/cancel':()=>trial.cancel(),
      // Recover, compare against the server-pinned account, and persist locally; never broadcast.
      '/api/verify-signature':()=>signatures.verifyAndSave(data),
    };
    if(!routes[url.pathname])return reply(res,404,{error:'Not found'});
    reply(res,200,await routes[url.pathname]());
  }catch(e){reply(res,400,{error:String(e)});}
});
const closeJournals=()=>{try{relay?.close();}finally{journal.close();}};
server.on('error',e=>{closeJournals();console.error(String(e));process.exitCode=1;});
server.listen(port,'127.0.0.1',()=>console.log(JSON.stringify({url:origin,relayBroadcastEnabled:relay!==null,directTrialBroadcast:false,adapterBundleSha256:adapterSha,
  note:relay?'REAL NILE BROADCAST ENABLED via relay: each transaction needs the RELAY and BROADCAST confirmations; submits only to nile.trongrid.io for '+ACCOUNT+'.'
    :'Broadcast disabled. Signatures are verified and stored in cache/signatures. Start with --enable-nile-broadcast to enable the relay.'},null,2)));
// Keep-alive browser connections would otherwise hold server.close() open; journals release locks only via closeJournals().
let closing=false;
const close=()=>{
  if(closing)return;closing=true;server.close();server.closeAllConnections();
  const attempt=left=>{try{closeJournals();process.exit(0);}catch(error){if(left>0)setTimeout(()=>attempt(left-1),200);else{console.error(String(error));process.exit(1);}}};
  attempt(25);
};
process.on('SIGINT',close);process.on('SIGTERM',close);


