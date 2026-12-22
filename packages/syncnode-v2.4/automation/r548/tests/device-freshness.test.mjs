import test from 'node:test';
import assert from 'node:assert/strict';
import { describeDeviceFreshness, DEVICE_STALE_AFTER_MS } from '../../../web/pwa/device-binding-ui.js';

const NOW = Date.UTC(2026, 11, 21, 12, 0, 0);

test('should treat a device seen within the window as online', () => {
  const f = describeDeviceFreshness({ lastSeenAt: NOW - 30_000 }, NOW);
  assert.deepEqual([f.stale, f.labelZh], [false, '最后在线 刚刚']);
  assert.equal(describeDeviceFreshness({ lastSeenAt: NOW - DEVICE_STALE_AFTER_MS }, NOW).stale, false);
});

test('should flag a device not seen for longer than the window as stale', () => {
  const minutes = describeDeviceFreshness({ lastSeenAt: NOW - DEVICE_STALE_AFTER_MS - 60_000 }, NOW);
  assert.deepEqual([minutes.stale, minutes.labelZh], [true, '最后在线 11 分钟前']);
  const days = describeDeviceFreshness({ lastSeenAt: NOW - 2 * 86_400_000 }, NOW);
  assert.deepEqual([days.stale, days.labelZh], [true, '最后在线 2 天前']);
});

test('should treat missing or malformed lastSeenAt as never seen', () => {
  for (const row of [null, undefined, {}, { lastSeenAt: null }, { lastSeenAt: '1700000000000' }, { lastSeenAt: 1.5 }]) {
    const f = describeDeviceFreshness(row, NOW);
    assert.deepEqual([f.stale, f.lastSeenAt, f.labelZh], [true, null, '从未上线领取批准']);
  }
});
