/**
 * R5.45 helper — load Bridge verified manifest and expose injection summary for preflight/docs.
 * Does not invent Runner APIs; reuses syncnode-ictrl-bridge verified-bindings.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const bridgeVerifiedHref = pathToFileURL(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../syncnode-ictrl-bridge/src/verified-bindings.mjs',
  ),
).href;

export async function loadRealIctrlInjection(manifestPath = process.env.SYNCNODE_ICTRL_VERIFIED_MANIFEST) {
  if (!manifestPath) {
    return {
      ok: false,
      code: 'ICTRL_MANIFEST_PATH',
      hint: 'Set SYNCNODE_ICTRL_VERIFIED_MANIFEST to inject RealIctrlAdapter',
    };
  }
  const { createRealIctrlAdapterFromManifest } = await import(bridgeVerifiedHref);
  const injected = await createRealIctrlAdapterFromManifest(manifestPath);
  return {
    ok: true,
    mode: injected.mode,
    realDeviceVerified: injected.realDeviceVerified,
    runnerId: injected.manifest.runnerId,
    bindings: injected.bindings,
    adapter: injected.adapter,
    manifest: injected.manifest,
  };
}
