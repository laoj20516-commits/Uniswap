import test from 'node:test';
import assert from 'node:assert/strict';
import {createUnifiedMigrationController} from '../unified-migration-controller.mjs';
import {createDeviceNavigationAdapter} from '../device-navigation-adapter.mjs';

const owner='41'+'12'.repeat(20);
const selectors={appId:'org.tronlink.test',walletManage:'manage',targetWallet:'wallet',exportEntry:'export',authGateMarker:'auth'};
function driverFixture(){
 const calls=[];
 return {calls,async activateApp(id){calls.push(id);},
  $(selector){return {async click(){calls.push(selector);},async isDisplayed(){return true;}};},
  async deleteSession(){calls.push('delete');}};
}

test('controller uses R537 navigation and stops for official holder confirmation',async()=>{
 const ctl=createUnifiedMigrationController();
 const {lock}=ctl.confirmPlan({ownerAddress:owner,importMode:'PRIVATE_KEY'});
 ctl.createTask(lock.taskId);
 const driver=driverFixture();
 const out=await ctl.runDeviceNavigation(lock.taskId,{driver,selectors});
 assert.equal(out.view.status,'EXPORT_CONFIRMATION_REQUIRED');
 assert.equal(out.navigation.NAV_ONLY_COMPLETE,true);
 assert.deepEqual(driver.calls,[selectors.appId,'manage','wallet','export']);
 assert.equal(ctl.view(lock.taskId).OWNER_KEYVAULT_READY,false);
});

test('incomplete navigation cannot advance controller to holder confirmation',async()=>{
 const ctl=createUnifiedMigrationController({runNavigation:async()=>({ok:false})});
 const {lock}=ctl.confirmPlan({ownerAddress:owner,importMode:'V3_KEYSTORE'});
 ctl.createTask(lock.taskId);
 await assert.rejects(ctl.runDeviceNavigation(lock.taskId,{driver:driverFixture(),selectors}),{code:'NAVIGATION_INCOMPLETE'});
 assert.equal(ctl.view(lock.taskId).status,'DEVICE_NAVIGATION');
});

test('owner override is rejected before device interaction',async()=>{
 const driver=driverFixture();
 await assert.rejects(createDeviceNavigationAdapter().navigateToExport({ownerAddress:owner},
  {driver,selectors,expectedOwnerBase58:'41'+'34'.repeat(20)}),{code:'PLAN_OWNER_MISMATCH'});
 assert.deepEqual(driver.calls,[]);
});

test('adapter closes only sessions it creates even when navigation fails',async()=>{
 const driver=driverFixture();
 const adapter=createDeviceNavigationAdapter({createDriver:async()=>driver,runNavigation:async()=>{throw Error('disconnected');}});
 await assert.rejects(adapter.navigateToExport({ownerAddress:owner},{selectors}),/disconnected/);
 assert.deepEqual(driver.calls,['delete']);
});
