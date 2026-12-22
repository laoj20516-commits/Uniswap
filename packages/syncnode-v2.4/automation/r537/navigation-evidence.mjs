/**
 * Desensitized R5.37 navigation / handoff evidence builders.
 */
import {evaluateV3AcquisitionChannel} from '../r535/src/v3-acquisition-flow.mjs';

export function buildNavOnlyEvidence(navResult={},task=null){
 const nav=navResult.NAV_ONLY_COMPLETE===true||navResult.NAV_REACHED_EXPORT_SCREEN===true;
 return {
  phase:'R5.37_NAV_ONLY',
  mode:'NAV_ONLY',
  capturedAt:new Date().toISOString(),
  taskId:task?.taskId??null,
  status:task?.status??null,
  NAV_ONLY_COMPLETE:nav,
  NAV_REACHED_EXPORT_SCREEN:nav,
  HOLDER_EXPORT_CONFIRMED:false,
  V3_RECEIVED:false,
  V3_CLIPBOARD_CAPTURED:false,
  OWNER_KEYVAULT_READY:false,
  steps:(navResult.steps||[]).map(s=>({id:s.id,ok:s.ok===true,name:s.name,skipped:s.skipped===true})),
  shareExtensionPrerequisite:false,
  note:'NAV_ONLY_COMPLETE ≠ V3_RECEIVED ≠ OWNER_KEYVAULT_READY',
 };
}

export function buildChannelSnapshot(fields={}){
 const channel=evaluateV3AcquisitionChannel({
  NAV_REACHED_EXPORT_SCREEN:fields.NAV_ONLY_COMPLETE===true||fields.NAV_REACHED_EXPORT_SCREEN===true,
  HOLDER_EXPORT_CONFIRMED:fields.HOLDER_EXPORT_CONFIRMED===true||fields.OWNER_EXPORT_CONFIRMED===true,
  V3_IN_PWA:fields.V3_RECEIVED===true||fields.V3_IN_PWA===true||fields.V3_CLIPBOARD_CAPTURED===true,
  WINDOWS_PATH_REUSABLE:fields.WINDOWS_PATH_REUSABLE===true,
 });
 return {
  ...channel,
  NAV_ONLY_COMPLETE:fields.NAV_ONLY_COMPLETE===true,
  V3_RECEIVED:fields.V3_RECEIVED===true||fields.V3_CLIPBOARD_CAPTURED===true,
  note:'Do not equate NAV_ONLY_COMPLETE with V3_RECEIVED or OWNER_KEYVAULT_READY',
 };
}
