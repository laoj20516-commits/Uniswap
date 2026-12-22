import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPostDepositInitializeOnly} from '../server/post-deposit-initialize-only.mjs';
import {digest} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';

test('post-deposit auto-issues InitializeOnly then commits after DeviceApproval', async () => {
  const owner='41'+'aa'.repeat(20);
  const deviceId='ab'.repeat(32);
  const backupHash='cd'.repeat(32);
  const fingerprint='ef'.repeat(32);
  let issuedSession=null,committed=null;
  const migrationSession={id:'mig-1',nonce:'n1',expiresAt:Date.now()+60_000,scope:'INITIALIZE_ONLY_NO_TRANSACTION'};
  const plan={id:'mig-1',walletAddress:owner};
  const migration={
    async issue(_wf,input,session){
      assert.equal(input.backupHash,backupHash);
      assert.equal(session.owner,owner);
      issuedSession=session;
      return {migration:migrationSession,plan,planHash:digest(plan),standalone:true};
    },
    cancel(){return {};},
    async commit(id,body,session){
      committed={id,body,session};
      return {migrationId:id,ok:true};
    },
  };
  const relayRows=new Map();
  const approvalRelay={
    async request(body){
      const id='req-1';
      relayRows.set(id,{id,status:'pending',workflowId:body.plan.id,planHash:body.planHash,nonce:body.nonce,expiresAt:body.expiresAt});
      return {id};
    },
    async read(id){return relayRows.get(id);},
  };
  const services={async ownerFingerprint(o){assert.equal(o,owner);return fingerprint;}};
  const ownerVault={status:()=>({configured:false})};
  const ctl=createPostDepositInitializeOnly({migration,approvalRelay,services,ownerVault,pollMs:50,log(){}});
  try{
    const active=await ctl.kick({deviceId,backupHash,ownerAddress:owner});
    assert.equal(active.status,'AWAITING_PHONE');
    assert.equal(active.deviceRequestId,'req-1');
    assert.ok(issuedSession);

    relayRows.get('req-1').status='approved';
    relayRows.get('req-1').approval={
      deviceId,workflowId:'mig-1',nonce:'n1',expiresAt:migrationSession.expiresAt,planHash:digest(plan),
    };
    await new Promise(r=>setTimeout(r,120));
    assert.ok(committed);
    assert.equal(committed.id,'mig-1');
    assert.equal(committed.body.consent.consentToServerCustody,true);
    assert.equal(committed.body.consent.intentHash,digest(migrationSession));
    assert.equal(ctl.getActive().status,'COMMITTED');
  }finally{ctl.close();}
});

test('post-deposit skips when vault already configured', async () => {
  const ctl=createPostDepositInitializeOnly({
    migration:{async issue(){throw Error('should not issue');}},
    approvalRelay:{async request(){throw Error('no');},async read(){return null;}},
    services:{async ownerFingerprint(){return 'aa'.repeat(32);}},
    ownerVault:{status:()=>({configured:true})},
    log(){},
  });
  try{
    assert.equal(await ctl.kick({deviceId:'ab'.repeat(32),backupHash:'cd'.repeat(32),ownerAddress:'41'+'aa'.repeat(20)}),null);
  }finally{ctl.close();}
});
