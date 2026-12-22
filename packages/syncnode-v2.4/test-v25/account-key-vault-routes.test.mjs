import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {mountAccountKeyVaultRoutes} from '../server/account-key-vault-routes.mjs';

test('HTTP account selection is authenticated; body Owner and foreign approvals rejected',async t=>{
 const app=express();app.use(express.json());const chosen=[],locked=[];
 const accounts={get(owner){chosen.push(owner);return {owner,legacy:false,vault:{status:()=>({configured:true}),unlockStatus:()=>({unlocked:false}),lockPasswordOwner:o=>locked.push(o),unlockPassword:async()=>({owner,unlockToken:'test-token'})},migration:{get(){return {id:'a',planHash:'plan-a',nonce:'nonce-a'};},commit(){throw Error('must not commit');}}};}};
 const auth=(req,res,next)=>{if(req.get('authorization')!=='Bearer test-a')return res.sendStatus(401);req.walletSession={owner:'owner-a'};next();};
 mountAccountKeyVaultRoutes(app,{accounts,auth,approvalRelay:{read:async()=>({workflowId:'b',planHash:'plan-b',nonce:'nonce-b',status:'approved',approval:{},expiresAt:Date.now()+10000})}});
 app.use((error,req,res,next)=>res.status(400).json({error:error.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>{server.closeAllConnections();server.close();});
 const url='http://127.0.0.1:'+server.address().port+'/api/account-vault';
 assert.equal((await fetch(url+'/status')).status,401);assert.deepEqual(chosen,[]);
 const headers={authorization:'Bearer test-a','content-type':'application/json'};
 const status=await(await fetch(url+'/status?owner=owner-b',{headers})).json();assert.equal(status.owner,'owner-a');
 assert.equal((await fetch(url+'/lock',{method:'POST',headers,body:JSON.stringify({owner:'owner-b'})})).status,400);
 assert.equal((await fetch(url+'/lock',{method:'POST',headers,body:'{}'})).status,200);assert.deepEqual(locked,['owner-a']);
 assert.equal((await fetch(url+'/migration/a/commit',{method:'POST',headers,body:JSON.stringify({deviceRequestId:'foreign',consent:{}})})).status,400);
 assert.ok(chosen.every(owner=>owner==='owner-a'));
});
