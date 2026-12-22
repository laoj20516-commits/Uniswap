import fs from 'node:fs';import path from 'node:path';
import {generateKeyPairSync,createHash,sign,randomBytes} from 'node:crypto';
import {deviceApprovalPayload} from '../../scripts/unified-workflow/device-approval.mjs';

// Android Keystore stand-in: a P-256 device key enrolled in a V2.4 relay ledger written in its exact state.json shape.
export function pairedDevice(dir){
 const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const der=publicKey.export({type:'spki',format:'der'});const deviceId=createHash('sha256').update(der).digest('hex');
 const stateFile=path.join(dir,'state.json');
 fs.writeFileSync(stateFile,JSON.stringify({pairings:{},devices:{[deviceId]:{deviceId,publicKey:der.toString('base64'),registeredAt:Date.now()}},tasks:{},results:{},nonces:{}}));
 const approve=(view,{nonce=randomBytes(16).toString('hex'),expiresAt=view.plan.expiresAt,planHash=view.planHash,ownerAddress=view.plan.walletAddress,key=privateKey,id=deviceId,workflowId}={})=>{
  const fields={deviceId:id,ownerAddress,...(workflowId?{workflowId}:{}),planHash,nonce,expiresAt};
  return {...fields,signature:sign('sha256',Buffer.from(deviceApprovalPayload(fields),'utf8'),key).toString('base64')};
 };
 return {deviceId,stateFile,approve,privateKey};
}
