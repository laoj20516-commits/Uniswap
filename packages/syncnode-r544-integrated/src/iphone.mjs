// The device-control adapter is intentionally capability-driven. No undocumented iCTRL API is assumed.
export async function navigateToBackupEntry({controller,session,expectedBundleId,steps}) {
 if(!controller || !session?.verified || !expectedBundleId || !Array.isArray(steps)||!steps.length)throw Error('CONTROL_SESSION_REQUIRED');
 await controller.activateApp({session,bundleId:expectedBundleId});
 const evidence=[];
 for(const step of steps){
   const snapshot=await controller.snapshot({session});
   if(!snapshot || !step?.selector)throw Error('SCREEN_EVIDENCE_MISSING');
   const match=await controller.find({session,snapshot,selector:step.selector});
   if(!match)throw Error(`NAVIGATION_BLOCKED:${step.name}`);
   await controller.tap({session,match});evidence.push({name:step.name,matched:true});
 }
 return {status:'BACKUP_ENTRY_REACHED_UNVERIFIED',evidence};
}
