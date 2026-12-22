import {syncRelayClock, relayClockOffsetMs} from './shared/relay-clock.js';
import {createRelayClockGate} from './relay-clock-gate.mjs';

const timeoutMs = Number(new URLSearchParams(location.search).get('timeout')) || 1500;
const gate = createRelayClockGate({syncRelayClock, relayClockOffsetMs, timeoutMs});
const $ = (id) => document.getElementById(id);

$('sync').onclick = async () => {
  $('sync').disabled = true;
  try {
    const result = await gate.run();
    $('status').textContent = result.status;
    $('result').textContent = JSON.stringify(result);
  } finally {
    $('sync').disabled = false;
  }
};
