import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildPhoneBridgeHref,
  buildPhoneWcHref,
  buildWatchHref,
  WC_NILE_REV,
} from '../wc-session-urls.mjs';

describe('wc-session-urls', () => {
  it('should build phoneHref with autorun and rev', () => {
    const href = buildPhoneWcHref(
      'https://syncnode.example:8443',
      'https://syncnode.example:8443/workflow/',
    );
    const u = new URL(href);
    assert.equal(u.pathname, '/pwa/wc-nile.html');
    assert.equal(u.searchParams.get('autorun'), '1');
    assert.equal(u.searchParams.get('rev'), WC_NILE_REV);
    assert.equal(u.searchParams.get('workflowOrigin'), 'https://syncnode.example:8443');
  });

  it('should build watch and bridge hrefs', () => {
    const origin = 'https://syncnode.example:8443';
    const phone = buildPhoneWcHref(origin, `${origin}/workflow/`);
    const watch = new URL(buildWatchHref(origin, `${origin}/workflow/`));
    assert.equal(watch.pathname, '/pwa/wc-watch.html');
    const bridge = new URL(buildPhoneBridgeHref(origin, `${origin}/workflow/`, phone));
    assert.equal(bridge.pathname, '/pwa/wc-phone-bridge.html');
    assert.equal(bridge.searchParams.get('phoneHref'), phone);
  });
});
