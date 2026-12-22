import https from 'node:https';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {openWalletSessionLedger} from './wallet-session-ledger.mjs';
import {createApp} from './app.mjs';
import {hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {defaultAcl} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {presentIssuedPairing} from '../scripts/pairing-qr-display.mjs';
const deviceWebAuthn=process.env.DEVICE_WEBAUTHN_ORIGIN&&process.env.DEVICE_WEBAUTHN_RP_ID?{origin:process.env.DEVICE_WEBAUTHN_ORIGIN,rpId:process.env.DEVICE_WEBAUTHN_RP_ID}:null;
// Funnel shared origin: WORKFLOW_ORIGIN defaults to DEVICE_WEBAUTHN_ORIGIN so Deposit hits V2.5 via /api path-split.
const workflowOrigin=process.env.WORKFLOW_ORIGIN||deviceWebAuthn?.origin||null;
// Dynamic Owner: never default to a fixed wallet. Set DEVICE_APPROVAL_OWNER explicitly when WebAuthn auto-acceptance plans are enabled.
const acceptanceOwner=deviceWebAuthn&&process.env.DEVICE_APPROVAL_OWNER?process.env.DEVICE_APPROVAL_OWNER:null;
if(acceptanceOwner)hexAddress(acceptanceOwner);
const dataDir=path.resolve(process.env.DATA_DIR||'data');
const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const app=createApp({walletSessionLedger:openWalletSessionLedger(process.env.SYNCNODE_WALLET_SESSION_DB),dir:process.env.DATA_DIR||'data',adminToken:process.env.ADMIN_TOKEN,deviceWebAuthn,workflowOrigin,autoPairing:Boolean(deviceWebAuthn),acceptanceOwner,onPairingIssued:deviceWebAuthn?issued=>presentIssuedPairing({code:issued.code,origin:issued.origin,workflowOrigin:issued.workflowOrigin||workflowOrigin,secretsDir:path.resolve(process.env.PAIRING_SECRETS_DIR||path.join(dataDir,'..','secrets')),statePath:path.join(dataDir,'state.json'),acl:defaultAcl(),repoRoot}):null});
https.createServer({key:fs.readFileSync(process.env.TLS_KEY||'certs/key.pem'),cert:fs.readFileSync(process.env.TLS_CERT||'certs/cert.pem'),minVersion:'TLSv1.2'},app).listen(Number(process.env.PORT||8443),process.env.BIND||'127.0.0.1',()=>console.log('SyncNode HTTPS ready'));
