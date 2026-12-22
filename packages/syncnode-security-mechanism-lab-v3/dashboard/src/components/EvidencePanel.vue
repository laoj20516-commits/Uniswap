<script setup>
import { ref } from 'vue';

const props = defineProps({
  indexMeta: { type: Object, required: true },
});

const preview = ref(null);
const previewName = ref('');
const err = ref('');

async function openEvidence(file) {
  err.value = '';
  previewName.value = file;
  try {
    const res = await fetch(`./data/${file}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    const text = await res.text();
    preview.value = text.length > 12000 ? `${text.slice(0, 12000)}\n…(truncated)` : text;
  } catch (e) {
    err.value = String(e.message || e);
    preview.value = null;
  }
}
</script>

<template>
  <section>
    <h2>证据快照</h2>
    <p class="muted">{{ indexMeta.note }}</p>
    <ul>
      <li v-for="e in indexMeta.evidence || []" :key="e.file">
        <button type="button" @click="openEvidence(e.file)">{{ e.id }}</button>
      </li>
    </ul>
    <p v-if="!(indexMeta.evidence || []).length" class="muted">暂无 evidence/ms01 快照；先运行 sync-data。</p>
    <p v-if="err" class="err">{{ err }}</p>
    <pre v-if="preview" class="mono">{{ previewName }}

{{ preview }}</pre>
  </section>
</template>

<style scoped>
h2 {
  margin: 0 0 0.5rem;
  font-size: 1.05rem;
}

ul {
  list-style: none;
  padding: 0;
  margin: 0.75rem 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

pre {
  margin: 0.75rem 0 0;
  padding: 0.75rem;
  background: #0a101c;
  border: 1px solid var(--line);
  border-radius: 0.5rem;
  max-height: 22rem;
  overflow: auto;
  white-space: pre-wrap;
}

.err {
  color: var(--bad);
}
</style>
