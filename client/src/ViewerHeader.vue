<script setup lang="ts">
import Icon from './Icon.vue'
import { t } from './i18n'

defineProps<{ title: string; back?: string; status?: string; preview?: boolean }>()
</script>

<template>
  <header class="viewer-header">
    <RouterLink v-if="back" class="back" :to="back" :aria-label="t('nav.back')" :title="t('nav.back')">
      <Icon name="back" /><span>{{ t('nav.designs') }}</span>
    </RouterLink>
    <span v-if="back" aria-hidden="true" class="slash">/</span>
    <h1 class="truncate" :title="title">{{ title }}</h1>
    <span v-if="status" class="mode truncate" :title="status"> <Icon v-if="preview" name="eye" />{{ status }} </span>
    <div v-if="$slots.default" class="actions"><slot /></div>
  </header>
</template>

<style scoped>
.viewer-header {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 66px;
  flex: none;
  padding: 0 clamp(16px, 3vw, 40px);
  border-bottom: 1px solid var(--line);
  background: var(--bg);
}
.back,
.mode,
.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.back {
  min-height: 38px;
  font-size: 18px;
  font-weight: 500;
  color: var(--secondary);
  letter-spacing: -0.02em;
}
.back:hover {
  color: var(--text);
}
.slash {
  font-size: 18px;
  color: var(--muted);
}
h1 {
  font-size: 18px;
  letter-spacing: -0.02em;
  line-height: 26px;
  min-width: 0;
}
.mode {
  color: var(--muted);
  font-size: 13px;
  gap: 6px;
  max-width: 32%;
}
.mode svg {
  width: 16px;
}
.actions {
  margin-left: auto;
  gap: 12px;
}
@media (max-width: 900px) {
  .viewer-header {
    gap: 10px;
  }
  .back span,
  .slash {
    display: none;
  }
  .back {
    justify-content: center;
    width: 34px;
    margin-left: -6px;
  }
}
@media (max-width: 700px) {
  .viewer-header {
    height: 56px;
    gap: 6px;
  }
  h1 {
    font-size: 16px;
  }
  .viewer-header:has(.actions) .mode {
    display: none;
  }
  .actions {
    gap: 4px;
  }
}
</style>
