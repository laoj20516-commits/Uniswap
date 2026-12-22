import test from 'node:test';
import assert from 'node:assert/strict';
import { createDelegatedPlan, readDelegatedPlanForm } from './delegated-exec.mjs';

function $(map) {
  return (id) => map[id] || null;
}

test('should refuse to create a plan without a Base58 recipient', async () => {
  const fields = {
    'delegated-reviewed': { checked: true },
    'delegated-recipient': { value: '' },
    'delegated-approve-amount': { value: '1000000' },
    'delegated-per-tx': { value: '1000000' },
    'delegated-total': { value: '1000000' },
    'delegated-count': { value: '3' },
    'delegated-hours': { value: '24' },
  };
  await assert.rejects(
    () => createDelegatedPlan({
      fetchApi: async () => { throw Error('must not call API'); },
      $: $(fields),
      owner: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd',
      spender: 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi',
    }),
    /收款白名单/,
  );
});

test('should read approve amount from delegated-approve-amount', () => {
  const body = readDelegatedPlanForm($({
    'delegated-recipient': { value: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd' },
    'delegated-approve-amount': { value: '1000000' },
    'delegated-per-tx': { value: '1000000' },
    'delegated-total': { value: '1000000' },
    'delegated-count': { value: '3' },
    'delegated-hours': { value: '24' },
  }), { owner: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd', spender: 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi' });
  assert.equal(body.approveAmountBaseUnits, '1000000');
  assert.equal(body.recipient, 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd');
});
