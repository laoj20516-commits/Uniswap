/**
 * Production WebAuthn adapter for R5.37 WDT.
 * Same verification surface as createWebAuthnDevices (@simplewebauthn/server):
 * full assertion — never raw ECDSA; ECDH remains a separate step after verify.
 */
import {createWebAuthnDevices} from '../../server/webauthn-device.mjs';
import {createWirelessDeviceTrust} from './wireless-device-trust.mjs';

/**
 * @param {object} opts
 * @param {string} opts.origin exact HTTPS origin
 * @param {string} [opts.rpId] defaults to origin hostname
 * @param {object} [opts.webauthn] optional override of verifyRegistrationResponse/verifyAuthenticationResponse
 * @param {object} [opts.wdtOpts] extra createWirelessDeviceTrust options
 */
export function createProductionWdt(opts={}){
 const origin=opts.origin;
 if(typeof origin!=='string'||!origin.startsWith('https://')){
  throw Object.assign(Error('exact HTTPS origin required for production WDT'),{code:'WDT_ORIGIN'});
 }
 const rpId=opts.rpId||new URL(origin).hostname;
 const devices=createWebAuthnDevices({origin,rpId,webauthn:opts.webauthn});
 const wdt=createWirelessDeviceTrust({
  origin,
  rpId,
  webauthn:{
   registration:devices.registration,
   assertion:devices.assertion,
  },
  ...(opts.wdtOpts||{}),
  // never allow stub in production factory
  allowTestStubAssertion:false,
 });
 return {
  wdt,
  webauthn:devices,
  origin,
  rpId,
  productionVerifier:true,
  note:'WebAuthn assertion verify and ECDH key agreement are separate steps',
 };
}

/**
 * Build wdtOpts for createR537MigrationService when origin is known.
 * If origin invalid, returns empty opts (WDT still works with injected stub in tests only).
 */
export function productionWdtOptsForOrigin(origin,extra={}){
 try{
  const {wdt,origin:o,rpId,productionVerifier}=createProductionWdt({origin,...extra});
  return {
   wdt,
   meta:{origin:o,rpId,productionVerifier:true},
  };
 }catch{
  return {wdtOpts:{origin:null,rpId:null},meta:{productionVerifier:false}};
 }
}
