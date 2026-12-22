import {createPublicKey,verify} from 'node:crypto';
export function parseInstalledAppUid(output) {
 if(typeof output!=='string')throw Error('Invalid package UID output');
 const matches=[...output.matchAll(/^package:com\.syncnode\.test\s+uid:(\d+)\s*$/gm)];
 if(matches.length!==1)throw Error('Expected exactly one installed SyncNode package for user 0');
 const uid=Number(matches[0][1]);
 if(!Number.isSafeInteger(uid)||uid<10000)throw Error('Expected an ordinary application UID');
 return uid;
}
export function validateSignedDeviceInfo({state,deviceId,taskId,expected,now=Date.now()}) {
 const device=state.devices?.[deviceId],task=state.tasks?.[taskId],entry=state.results?.[taskId];
 if(!device||!task||!entry||task.deviceId!==deviceId||task.status!=='done')throw Error('No completed result bound to selected device and task');
 const bytes=Buffer.from(entry.envelope.payload,'base64');
 const key=createPublicKey({key:Buffer.from(device.publicKey,'base64'),format:'der',type:'spki'});
 if(!verify('sha256',bytes,key,Buffer.from(entry.envelope.signature,'base64')))throw Error('Result signature rejected');
 const result=JSON.parse(bytes.toString('utf8'));
 if(result.deviceId!==deviceId||result.taskId!==taskId||result.challenge!==task.challenge||result.type!=='DEVICE_INFO'||result.action!=='/device/result')throw Error('Signed result does not match task');
 if(!Number.isSafeInteger(result.timestamp)||now-result.timestamp>600000||result.timestamp>now+60000)throw Error('Fresh device result required (10 minutes)');
 if(!Number.isSafeInteger(expected.appUid))throw Error('Cannot determine installed app UID');
 for(const [k,v]of Object.entries(expected))if(result.info?.[k]!==v)throw Error('Selected ADB device mismatch: '+k);
 return result;
}
