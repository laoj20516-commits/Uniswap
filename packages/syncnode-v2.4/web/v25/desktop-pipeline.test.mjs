import test from 'node:test';
import assert from 'node:assert/strict';
import { renderDesktopPipeline, runCurrentDesktopStep } from './desktop-pipeline.mjs';

test('should click WalletConnect for connect step', () => {
  const clicks = [];
  const out = runCurrentDesktopStep(
    { currentStep: 'connect_phone_wallet' },
    (id) => clicks.push(id),
  );
  assert.deepEqual(out, { started: true, button: 'connect-wc' });
  assert.deepEqual(clicks, ['connect-wc']);
});

test('should not click a button on phone-offline step', () => {
  const out = runCurrentDesktopStep({ currentStep: 'phone_offline' }, () => {
    throw Error('should not click');
  });
  assert.equal(out.started, false);
});

test('should render step states into the list', () => {
  const items = [];
  const $ = (id) => {
    if (id === 'desktop-steps') {
      return { replaceChildren() { items.length = 0; }, append(node) { items.push(node.textContent); } };
    }
    if (id === 'desktop-pipeline-status') return { textContent: '' };
    if (id === 'desktop-pipeline-json') return { textContent: '' };
    if (id === 'unified-session-status') return { textContent: '' };
    return null;
  };
  renderDesktopPipeline({
    currentStep: 'edit_plan_on_desktop',
    PRODUCTION_E2E_SUCCESS: false,
    steps: [
      { id: 'connect_phone_wallet', title: '连接手机钱包', state: 'complete', detail: 'ok' },
      { id: 'edit_plan_on_desktop', title: '服务端提前编辑交易', state: 'ready', detail: 'fill' },
    ],
    modules: [],
    gates: {},
  }, $);
  assert.match(items[0], /complete/);
  assert.match(items[1], /ready/);
});
