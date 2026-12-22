import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildPhoneBridgeHref,
  buildPhoneWcHref,
  buildTronLinkOpenDappHref,
  buildWatchHref,
} from '../../../scripts/r566-wc-session-orchestrate.mjs';

describe('r566 wc-session orchestrate helpers', () => {
  it('should build phoneHref with autorun and workflowOrigin', () => {
    const href = buildPhoneWcHref(
      'https://syncnode.example:8443',
      'https://syncnode.example:8443/workflow/',
    );
    const u = new URL(href);
    assert.equal(u.pathname, '/pwa/wc-nile.html');
    assert.equal(u.searchParams.get('autorun'), '1');
    assert.equal(u.searchParams.get('workflowOrigin'), 'https://syncnode.example:8443');
  });

  it('should build watch, bridge, and TronLink open-dapp hrefs', () => {
    const origin = 'https://syncnode.example:8443';
    const phone = buildPhoneWcHref(origin, `${origin}/workflow/`);
    const watch = new URL(buildWatchHref(origin, `${origin}/workflow/`));
    assert.equal(watch.pathname, '/pwa/wc-watch.html');
    const bridge = new URL(buildPhoneBridgeHref(origin, `${origin}/workflow/`, phone));
    assert.equal(bridge.pathname, '/pwa/wc-phone-bridge.html');
    assert.equal(bridge.searchParams.get('phoneHref'), phone);
    const deeplink = buildTronLinkOpenDappHref(phone);
    assert.match(deeplink, /^tronlinkoutside:\/\/pull\.activity\?param=/);
  });
});
