<script setup lang="ts">
import { shallowRef } from 'vue'
import type { Design, Editor, Project } from '@workspace/shared'
import { t } from './i18n'
import { destinations, destination } from './preferences'
import Modal from './Modal.vue'
import Icon from './Icon.vue'

defineProps<{ doc: Design; project: Project }>()
const emit = defineEmits<{ close: []; choose: [target: Editor] }>()
const remember = shallowRef(false)
const icons = { preview: 'eye', web: 'web', desktop: 'desktop' } as const

function choose(target: Editor) {
  if (remember.value) destination.value = target
  emit('choose', target)
}
</script>

<template>
  <Modal :title="t('open.title')" @close="emit('close')">
    <div class="row">
      <span class="cover mini">
        <img v-if="doc.thumbnail" :src="doc.thumbnail" alt="" />
        <Icon v-else name="grid" />
      </span>
      <div class="min-w-0">
        <strong class="block truncate">{{ doc.name }}</strong>
        <p class="truncate">{{ project.name }}</p>
      </div>
    </div>
    <div class="choices">
      <button v-for="(icon, target) in icons" :key="target" class="row w-full" @click="choose(target)">
        <Icon :name="icon" />
        <span class="mr-auto">{{ t(destinations[target]) }}</span>
        <Icon name="next" />
      </button>
    </div>
    <label class="remember">
      <input v-model="remember" type="checkbox" />
      <Icon v-if="remember" name="check" />
      {{ t('open.remember') }}
    </label>
  </Modal>
</template>

<style scoped>
.choices {
  border-block: 1px solid var(--line);
  padding-block: 6px;
}
.choices button {
  min-height: 48px;
  padding: 8px;
  border-radius: 8px;
  font-size: 15px;
  font-weight: 500;
  text-align: left;
}
.choices button:is(:hover, :focus-visible) {
  background: var(--soft);
}
.choices button svg:last-child {
  color: var(--muted);
  width: 16px;
}
.modal.panel label.remember {
  display: grid;
  grid-template-columns: 18px 1fr;
  align-items: center;
  gap: 10px;
  min-height: 32px;
  cursor: pointer;
}
.remember input,
.remember svg {
  grid-area: 1/1;
  place-self: center;
}
.modal.panel .remember input {
  appearance: none;
  margin: 0;
  padding: 0;
  width: 18px;
  height: 18px;
  min-height: 0;
  border: 1px solid var(--muted);
  border-radius: 5px;
  background: transparent;
  cursor: pointer;
}
.modal.panel .remember:hover input {
  border-color: var(--text);
}
.modal.panel .remember input:checked {
  background: var(--text);
  border-color: var(--text);
}
.remember input:focus:not(:focus-visible) {
  outline: none;
}
.remember input:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}
.remember svg {
  width: 14px;
  height: 14px;
  stroke-width: 2.6;
  color: var(--menu);
  pointer-events: none;
}
@media (forced-colors: active) {
  .modal.panel .remember input {
    appearance: auto;
  }
  .remember svg {
    display: none;
  }
}
</style>
