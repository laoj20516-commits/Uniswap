import {buildNavOnlyEvidence} from './navigation-evidence.mjs';
export {assertExportSelectors,createAppiumNavHelper} from './export-navigation.mjs';

export function buildNavEvidenceFields(input={}){
 const e=buildNavOnlyEvidence(input);
 return {
  phase:e.phase,
  mode:'NAV_ONLY',
  shareExtensionPrerequisite:false,
  NAV_REACHED_EXPORT_SCREEN:e.NAV_REACHED_EXPORT_SCREEN,
  HOLDER_EXPORT_CONFIRMED:input.HOLDER_EXPORT_CONFIRMED===true,
  V3_IN_PWA:input.V3_IN_PWA===true,
  exportConfirmedByHolder:input.HOLDER_EXPORT_CONFIRMED===true,
  note:e.note,
 };
}
