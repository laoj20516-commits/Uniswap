<script setup>
defineProps({
  ms01: { type: Object, required: true },
  release: { type: Object, required: true },
});

function tone(s) {
  if (s === 'PASS' || s === 'COMPLETE') return 'ok';
  if (s === 'FAIL' || s === 'BLOCKED') return 'bad';
  return 'warn';
}
</script>

<template>
  <section class="cols">
    <div>
      <h2>MS01 门禁</h2>
      <p class="muted">
        {{ ms01.title }} ·
        <span class="badge" :class="tone(ms01.status)">{{ ms01.status }}</span>
        · {{ ms01.passed }}/{{ ms01.gates?.length || 0 }}
      </p>
      <ul>
        <li v-for="g in ms01.gates || []" :key="g.id">
          <code>{{ g.id }}</code>
          <span class="badge" :class="tone(g.status)">{{ g.status }}</span>
        </li>
      </ul>
    </div>
    <div>
      <h2>G01–G24 发布门禁</h2>
      <p class="muted">
        FINAL · passed {{ release.releaseGatesPassed }} · notRun {{ release.releaseGatesNotRun }}
      </p>
      <ul class="compact">
        <li v-for="g in release.gates || []" :key="g.id">
          <code>{{ g.id }}</code>
          <span class="badge" :class="tone(g.status)">{{ g.status }}</span>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.cols {
  display: grid;
  gap: 1.25rem;
}

@media (min-width: 720px) {
  .cols {
    grid-template-columns: 1fr 1fr;
  }
}

h2 {
  margin: 0 0 0.5rem;
  font-size: 1.05rem;
}

ul {
  list-style: none;
  padding: 0;
  margin: 0.75rem 0 0;
  display: grid;
  gap: 0.35rem;
}

li {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.35rem 0.45rem;
  border-bottom: 1px solid var(--line);
}

.compact {
  max-height: 22rem;
  overflow: auto;
}

code {
  font-family: var(--mono);
  font-size: 0.78rem;
}
</style>
