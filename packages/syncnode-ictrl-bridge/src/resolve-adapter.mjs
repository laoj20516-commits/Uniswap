/**
 * Choose Mock vs RealIctrlAdapter for the Bridge process.
 */
import { MockIctrlAdapter } from './adapters.mjs';
import { tryResolveRealIctrlInjection } from './verified-bindings.mjs';
import { createR545MockSurface } from './r545-mock-surface.mjs';
import { createR545RealSurface } from './r545-real-surface.mjs';

export async function resolveBridgeRuntime(opts = {}) {
  const forceMock = opts.forceMock === true
    || process.env.SYNCNODE_ICTRL_FORCE_MOCK === '1';

  if (!forceMock) {
    const injected = await tryResolveRealIctrlInjection(opts);
    if (injected) {
      const deviceId = process.env.SYNCNODE_ICTRL_DEVICE_ID
        || injected.manifest.deviceId
        || null;
      return {
        mode: 'REAL_INJECTED',
        realDeviceVerified: true,
        adapter: injected.adapter,
        r545: createR545RealSurface({
          adapter: injected.adapter,
          deviceId,
          runnerId: injected.manifest.runnerId,
        }),
        injection: injected,
      };
    }
  }

  const requireReal = process.env.SYNCNODE_ICTRL_REQUIRE_REAL === '1'
    || opts.requireReal === true;
  if (requireReal) {
    throw Object.assign(
      Error('SYNCNODE_ICTRL_VERIFIED_MANIFEST required when SYNCNODE_ICTRL_REQUIRE_REAL=1'),
      { code: 'ICTRL_REAL_REQUIRED' },
    );
  }

  const adapter = new MockIctrlAdapter(opts.mock || {});
  return {
    mode: 'MOCK_ONLY',
    realDeviceVerified: false,
    adapter,
    r545: createR545MockSurface({ adapter }),
    injection: null,
  };
}
