<script setup>
import { computed, onMounted, ref } from 'vue';
import StatusPanel from './components/StatusPanel.vue';
import GatesPanel from './components/GatesPanel.vue';
import EvidencePanel from './components/EvidencePanel.vue';

const tab = ref('status');
const loading = ref(true);
const error = ref('');
const indexMeta = ref(null);
const status = ref(null);
const ms01 = ref(null);
const gGates = ref(null);

const tabs = [
  { id: 'status', label: 'STATUS' },
  { id: 'gates', label: '门禁' },
  { id: 'evidence', label: '证据' },
];

const shellTitle = computed(() => status.value?.chineseName || '多层安全机制验证平台');

async function loadJson(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  return res.json();
}

async function reload() {
  loading.value = true;
  error.value = '';
  try {
    indexMeta.value = await loadJson('./data/index.json');
    status.value = await loadJson('./data/STATUS.json');
    ms01.value = await loadJson('./data/MS01-GATES.json');
    gGates.value = await loadJson('./data/G01-G24-ACCEPTANCE.json');
  } catch (e) {
    error.value = String(e.message || e);
  } finally {
    loading.value = false;
  }
}

onMounted(reload);
</script>

<template>
  <div class="shell">
    <header class="hero">
      <p class="eyebrow">SMV Lab · Vue PWA 壳 · 只读</p>
      <h1>{{ shellTitle }}</h1>
      <p class="lede">
        独立控制台，展示 STATUS / MS 门禁 / 证据快照。不接入 R5.46–R5.48 生产 PWA，不写生产钱包。
      </p>
      <div class="actions">
        <button class="primary" type="button" :disabled="loading" @click="reload">刷新快照</button>
        <span v-if="indexMeta" class="muted mono">synced {{ indexMeta.syncedAt }}</span>
      </div>
    </header>

    <nav class="tabs" aria-label="控制台分区">
      <button
        v-for="t in tabs"
        :key="t.id"
        type="button"
        :class="{ active: tab === t.id }"
        @click="tab = t.id"
      >
        {{ t.label }}
      </button>
    </nav>

    <p v-if="loading" class="muted">加载只读数据…</p>
    <p v-else-if="error" class="err">{{ error }} · 请先在 dashboard 目录执行 npm run sync-data / npm run dev</p>

    <main v-else class="panel">
      <StatusPanel v-if="tab === 'status'" :status="status" />
      <GatesPanel v-else-if="tab === 'gates'" :ms01="ms01" :release="gGates" />
      <EvidencePanel v-else :index-meta="indexMeta" />
    </main>

    <footer class="foot muted">
      readOnly={{ indexMeta?.readOnly }} · productionWalletAccess=false · FINAL ZIP 未宣称
    </footer>
  </div>
</template>

<style scoped>
.shell {
  max-width: 52rem;
  margin: 0 auto;
  padding: 1.25rem 1.25rem 3rem;
}

.hero {
  margin-bottom: 1.25rem;
}

.eyebrow {
  margin: 0 0 0.35rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  font-size: 0.72rem;
  color: var(--muted);
}

h1 {
  margin: 0 0 0.5rem;
  font-size: clamp(1.6rem, 4vw, 2.2rem);
  line-height: 1.15;
}

.lede {
  margin: 0 0 1rem;
  color: var(--muted);
  line-height: 1.55;
  max-width: 40rem;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
}

.tabs {
  display: flex;
  gap: 0.4rem;
  margin: 0 0 1rem;
  flex-wrap: wrap;
}

.tabs button.active {
  border-color: var(--accent);
  color: #dce8ff;
}

.panel {
  background: rgba(18, 26, 43, 0.92);
  border: 1px solid var(--line);
  border-radius: 0.85rem;
  padding: 1rem;
}

.err {
  color: var(--bad);
}

.foot {
  margin-top: 1.25rem;
  font-size: 0.75rem;
}
</style>
