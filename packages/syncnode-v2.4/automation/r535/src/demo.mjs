import {createReceiver,encryptForReceiver,decryptAtReceiver,createProductionReceiver,encryptProductionDeposit,decryptProductionDeposit,DEPOSIT_TRANSPORT_INFO} from './handoff.mjs';
import {createProductionAdapters} from './production-adapters.mjs';

const r=createReceiver();
const v3={version:3,address:'TEST_ONLY',crypto:{cipher:'aes-128-ctr',kdf:'scrypt',mac:'DEMO',ciphertext:'DEMO'}};
const packet=encryptForReceiver(r.publicKey,'test-session',v3);
const roundtrip=JSON.stringify(decryptAtReceiver(r.privateKey,packet))===JSON.stringify(v3);

// Production transport self-check (synthetic keystore string — not a real wallet).
const prod=createProductionReceiver();
const depositSession={
 id:'demo-deposit',purpose:'SyncNode.V25.OwnerBackup.Deposit',deviceId:'demo',ownerAddress:'41'+'a'.repeat(40),
 nonce:Buffer.from('0123456789abcdef0123456789abcdef').toString('base64url'),
 expiresAt:Date.now()+60000,serverPublicKey:prod.publicKey,recipientFingerprint:'x',
};
const upload=encryptProductionDeposit(prod.publicKey,depositSession,{keystore:'{"version":3,"demo":true}',password:'demo-password-not-real'});
const plain=decryptProductionDeposit(prod.privateKey,depositSession,upload);
const prodRoundtrip=JSON.parse(plain.toString('utf8'));
plain.fill(0);

const adapters=createProductionAdapters({});
console.log({
 mode:'DEMO_ONLY',
 roundtrip,
 productionDepositRoundtrip:prodRoundtrip.keystore.includes('"version":3')&&prodRoundtrip.password==='demo-password-not-real',
 depositTransport:DEPOSIT_TRANSPORT_INFO,
 authMode:adapters.meta.authMode,
 passkeyRequired:adapters.meta.passkeyRequired,
 walletCliWired:adapters.meta.walletCli,
 productionReady:adapters.meta.productionReady,
 note:'R5.36: optional createWalletCliAdapter + createProductionAdapters({...,walletCli}). V3 export remains TronLink official UI + PWA. Do not treat DEMO_ONLY as PRODUCTION_E2E_SUCCESS.',
});
