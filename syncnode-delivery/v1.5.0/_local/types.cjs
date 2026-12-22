const fs=require('fs'),f='server/lab/mock-lab-service.mjs',s=fs.readFileSync(f,'utf8')
let out=s.replaceAll('\r\n','\n')
.replace('function labErr','/** @param {string} message @param {string} code */\nfunction labErr')
.replace(/  const err = new Error\(message\);[^]*?return err;/,'  return Object.assign(new Error(message), {code, status});')
.replace('function vaultMaterial','/** @param {string} accountId */\nfunction vaultMaterial')
.replace('export function createMock','/** @param {{sessionTtlMs?:number,persistPath?:string}} [opts] */\nexport function createMock')
.replace('  const audit =', '  /** @type {Record<string,unknown>[]} */\n  const audit =')
.replace('  function pushAudit(entry) {','  /** @param {Record<string,unknown>} entry */\n  function pushAudit(entry) {\n    /** @type {Record<string,unknown>} */')
.replace('  function publicSession','  /** @param {{accountId:string,id:string,token:string,network:string,expiresAt:number,challengeDone:boolean,signed:boolean}} session */\n  function publicSession')
.replace('  function requireSession','  /** @param {string} authHeader */\n  function requireSession')
.replace(/^    (?!approval)(\w+)\(authHeader/gm,(m,n)=>{
 const extra={bindDevice:' @param {{deviceId?:string,ttlMs?:number}} [options]',setPermission:' @param {{state?:string}} [options]'}[n]||'';
 return '    /** @param {string} authHeader'+extra+' */\n'+m
})
.replace('this.session(authHeader).permissions','this.session(authHeader)?.permissions')
.replace('        tx.rolledBack = true;', '        Object.assign(tx, {rolledBack:true});')
fs.writeFileSync(f,s.includes('\r\n')?out.replaceAll('\n','\r\n'):out)
