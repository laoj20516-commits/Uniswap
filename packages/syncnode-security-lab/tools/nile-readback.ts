import{readBackLatestRun}from'../src/nile-acceptance.js';
const r=await readBackLatestRun();
console.log(JSON.stringify({file:r.file,reportStatus:r.reportStatus,reportPermissionState:r.reportPermissionState,permissionStatus:r.permissionStatus,transactions:r.transactions},null,2));
