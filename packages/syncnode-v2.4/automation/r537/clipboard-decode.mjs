/**
 * Shared clipboard payload decode — never logs content.
 * @param {string} encoded driver clipboard return (base64 or raw JSON UTF-8)
 * @returns {Buffer} UTF-8 keystore bytes (caller must zero)
 */
export function decodeClipboardPayload(encoded){
 if(!encoded||(typeof encoded==='string'&&!encoded.length)){
  throw Object.assign(Error('CLIPBOARD_EMPTY'),{code:'CLIPBOARD_EMPTY'});
 }
 let raw=Buffer.from(String(encoded).replace(/\s/g,''),'base64');
 if(raw[0]!==0x7b /* { */){
  const asText=Buffer.from(String(encoded),'utf8');
  if(asText[0]===0x7b){raw.fill(0);raw=asText;}
  else{
   raw.fill(0);
   throw Object.assign(Error('CLIPBOARD_EMPTY'),{code:'CLIPBOARD_EMPTY'});
  }
 }
 return raw;
}

export const CLIPBOARD_TRANSPORT=Object.freeze({
 WDA_FOREGROUND:'WDA_FOREGROUND',
 REMOTE_XPC:'REMOTE_XPC',
 PWA_CLIPBOARD:'PWA_CLIPBOARD',
});
