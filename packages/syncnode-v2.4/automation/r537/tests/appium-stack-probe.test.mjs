import test from 'node:test';
import assert from 'node:assert/strict';
import {probeAppiumHubStatus,probeAppiumSession} from '../appium-stack-probe.mjs';

test('probeAppiumHubStatus reads build.version from /status',async()=>{
 const out=await probeAppiumHubStatus('http://127.0.0.1:4723',async()=>({
  ok:true,
  json:async()=>({value:{ready:true,build:{version:'3.0.2'}}}),
 }));
 assert.equal(out.ok,true);
 assert.equal(out.appiumVersion,'3.0.2');
 assert.equal(out.source,'GET /status');
});

test('probeAppiumSession reads udid from capabilities',async()=>{
 const out=await probeAppiumSession('http://hub', 'sess-1',async()=>({
  ok:true,
  json:async()=>({value:{capabilities:{'appium:udid':'UDID-X','appium:automationName':'XCUITest','appium:platformVersion':'18.2'}}}),
 }));
 assert.equal(out.ok,true);
 assert.equal(out.udid,'UDID-X');
 assert.equal(out.automationName,'XCUITest');
});
