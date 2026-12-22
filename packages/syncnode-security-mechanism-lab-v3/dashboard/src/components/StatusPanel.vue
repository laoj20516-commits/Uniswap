<script setup>
import { computed } from 'vue';

const props = defineProps({
  status: { type: Object, required: true },
});

const milestoneRows = computed(() => {
  const m = props.status?.milestones || {};
  return Object.entries(m).map(([id, state]) => ({ id, state }));
});

function tone(state) {
  const s = String(state || '');
  if (s === 'COMPLETE' || s === 'FROZEN' || s === true) return 'ok';
  if (s === 'BLOCKED' || s === false) return 'bad';
  return 'warn';
}
</script>

<template>
  <section>
    <h2>STATUS.json</h2>
    <dl class="grid">
      <div>
        <dt>version</dt>
        <dd class="mono">{{ status.version }}</dd>
      </div>
      <div>
        <dt>designBaseline</dt>
        <dd><span class="badge" :class="tone(status.designBaseline)">{{ status.designBaseline }}</span></dd>
      </div>
      <div>
        <dt>currentMilestone</dt>
        <dd><span class="badge warn">{{ status.currentMilestone }}</span></dd>
      </div>
      <div>
        <dt>ms01Status</dt>
        <dd><span class="badge" :class="tone(status.ms01Status)">{{ status.ms01Status }}</span></dd>
      </div>
      <div>
        <dt>G01–G24</dt>
        <dd class="mono">{{ status.releaseGatesPassed }}/{{ status.releaseGatesTotal }} passed</dd>
      </div>
      <div>
        <dt>PRODUCTION_E2E_SUCCESS</dt>
        <dd><span class="badge bad">{{ String(status.PRODUCTION_E2E_SUCCESS) }}</span></dd>
      </div>
    </dl>

    <h3>里程碑</h3>
    <ul class="list">
      <li v-for="row in milestoneRows" :key="row.id">
        <strong>{{ row.id }}</strong>
        <span class="badge" :class="tone(row.state)">{{ row.state }}</span>
      </li>
    </ul>

    <h3>下一步</h3>
    <p class="muted">{{ status.nextAction }}</p>
  </section>
</template>

<style scoped>
h2,
h3 {
  margin: 0 0 0.75rem;
  font-size: 1.05rem;
}

h3 {
  margin-top: 1.25rem;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  gap: 0.75rem;
  margin: 0;
}

dt {
  color: var(--muted);
  font-size: 0.75rem;
}

dd {
  margin: 0.2rem 0 0;
}

.list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 0.45rem;
}

.list li {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--line);
  border-radius: 0.5rem;
}
</style>
