/**
 * R5.38 migration audit — JSON evidence (desensitized; never logs secrets).
 */
import {createHash} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {publicMigrationView} from './migration-state-machine.mjs';

/**
 * @param {object} ctx
 * @param {object} [extra] desensitized fields only
 */
export function buildMigrationAuditReport(ctx,extra={}){
 const view=publicMigrationView(ctx);
 const report={
  schema:'SyncNode.R538.MigrationAudit.v1',
  generatedAt:new Date().toISOString(),
  taskId:view.taskId,
  status:view.status,
  planHash:view.planHash,
  nonce:view.nonce,
  ownerAddress:view.ownerAddress,
  importMode:view.importMode,
  allowedOperations:view.allowedOperations,
  expiresAt:view.expiresAt,
  digests:view.digests,
  events:view.events,
  vaultInitialized:view.vaultInitialized,
  depositCompleted:view.depositCompleted,
  OWNER_KEYVAULT_READY:view.OWNER_KEYVAULT_READY===true,
  evidence:sanitizeExtra(extra),
 };
 report.reportHash=createHash('sha256').update(JSON.stringify({
  taskId:report.taskId,
  planHash:report.planHash,
  status:report.status,
  ownerAddress:report.ownerAddress,
  importMode:report.importMode,
  digests:report.digests,
  OWNER_KEYVAULT_READY:report.OWNER_KEYVAULT_READY,
 }),'utf8').digest('hex');
 return report;
}

/**
 * @param {object} report
 * @param {string} dir
 */
export function writeMigrationAuditReport(report,dir){
 mkdirSync(dir,{recursive:true});
 const file=path.join(dir,`R538_AUDIT_${report.taskId}.json`);
 writeFileSync(file,JSON.stringify(report,null,2),'utf8');
 return file;
}

export function createMigrationAudit(deps={}){
 const {evidenceDir=null}=deps;
 return {
  build:buildMigrationAuditReport,
  write(ctx,extra={}){
   const report=buildMigrationAuditReport(ctx,extra);
   if(!evidenceDir)return {report,path:null};
   const file=writeMigrationAuditReport(report,evidenceDir);
   return {report,path:file};
  },
 };
}

function sanitizeExtra(extra){
 if(!extra||typeof extra!=='object')return {};
 const out={};
 for(const [k,v] of Object.entries(extra)){
  if(/password|keystore|clipboard|raw|private|secret|mnemonic/i.test(k))continue;
  if(typeof v==='string'||typeof v==='number'||typeof v==='boolean'||v===null)out[k]=v;
  else if(Array.isArray(v)&&v.every(x=>typeof x==='string'||typeof x==='number'))out[k]=v;
 }
 return out;
}
