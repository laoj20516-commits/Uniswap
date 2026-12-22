import {createHash,createHmac,generateKeyPairSync,randomBytes,sign} from 'node:crypto';

const sha256=data=>createHash('sha256').update(data).digest();
const b64url=bytes=>Buffer.from(bytes).toString('base64url');

// Platform-authenticator stand-in that produces real WebAuthn assertions (ES256 over authenticatorData || SHA-256(clientDataJSON))
// so @simplewebauthn/server verifies genuine cryptography. PRF is modelled as HMAC-SHA-256 over the eval input (hmac-secret style).
export function p256Passkey({rpId='localhost',origin='https://localhost:8785'}={}){
 const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const jwk=publicKey.export({format:'jwk'}),credentialId=b64url(randomBytes(16)),prfSecret=randomBytes(32);let counter=0;
 const coordinate=value=>Buffer.concat([Buffer.from([0x58,0x20]),Buffer.from(value,'base64url')]);
 const publicKeyCose=new Uint8Array(Buffer.concat([Buffer.from([0xa5,0x01,0x02,0x03,0x26,0x20,0x01,0x21]),coordinate(jwk.x),Buffer.from([0x22]),coordinate(jwk.y)]));
 const prf=input=>new Uint8Array(createHmac('sha256',prfSecret).update(input).digest());
 function assert(options,{atOrigin=origin,forRpId=rpId,userVerified=true,withPrf=true,prfOutput=null,id=credentialId,key=privateKey,challenge=options.challenge}={}){
  counter++;
  const clientDataJSON=Buffer.from(JSON.stringify({type:'webauthn.get',challenge,origin:atOrigin,crossOrigin:false}),'utf8');
  const count=Buffer.alloc(4);count.writeUInt32BE(counter);
  const authenticatorData=Buffer.concat([sha256(forRpId),Buffer.from([userVerified?0x05:0x01]),count]);
  const signature=sign('sha256',Buffer.concat([authenticatorData,sha256(clientDataJSON)]),key);
  const first=options.extensions?.prf?.eval?.first;
  const extensions=withPrf&&first?{prf:{results:{first:b64url(prfOutput??prf(Buffer.from(first,'base64url')))}}}:{};
  return {id,rawId:id,type:'public-key',response:{clientDataJSON:b64url(clientDataJSON),authenticatorData:b64url(authenticatorData),signature:b64url(signature)},clientExtensionResults:extensions,authenticatorAttachment:'platform'};
 }
 // "none" attestation: authData = rpIdHash || flags (UP|UV|AT) || counter || AAGUID || credentialId || COSE key.
 function register(options,{atOrigin=origin,forRpId=rpId,userVerified=true,prfEnabled=true,challenge=options.challenge}={}){
  const clientDataJSON=Buffer.from(JSON.stringify({type:'webauthn.create',challenge,origin:atOrigin,crossOrigin:false}),'utf8');
  const rawId=Buffer.from(credentialId,'base64url'),idLength=Buffer.alloc(2);idLength.writeUInt16BE(rawId.length);
  const authData=Buffer.concat([sha256(forRpId),Buffer.from([userVerified?0x45:0x41]),Buffer.alloc(4),Buffer.alloc(16),idLength,rawId,Buffer.from(publicKeyCose)]);
  const text=s=>Buffer.concat([Buffer.from([0x60+s.length]),Buffer.from(s,'utf8')]);
  const bytesHead=n=>n<24?Buffer.from([0x40+n]):n<256?Buffer.from([0x58,n]):Buffer.from([0x59,n>>8,n&255]);
  const attestationObject=Buffer.concat([Buffer.from([0xa3]),text('fmt'),text('none'),text('attStmt'),Buffer.from([0xa0]),text('authData'),bytesHead(authData.length),authData]);
  return {id:credentialId,rawId:credentialId,type:'public-key',response:{clientDataJSON:b64url(clientDataJSON),attestationObject:b64url(attestationObject),transports:['internal','hybrid']},clientExtensionResults:prfEnabled?{prf:{enabled:true}}:{},authenticatorAttachment:'platform'};
 }
 return {credentialId,publicKeyCose,privateKey,prf,assert,register,rpId};
}
