<script setup lang="ts">
import DesignSummary from './DesignSummary.vue'
import { shallowRef } from 'vue'
import type { Design, Editor, Project } from '@workspace/shared'
import { t } from './i18n'
import { destinations, destination } from './preferences'
import Modal from './Modal.vue'
import Icon from './Icon.vue'

defineProps<{ doc: Design; project: Project }>()
const emit = defineEmits<{ close: []; choose: [target: Editor] }>()
const remember = shallowRef(false)
const icons = { preview: 'eye', desktop: 'desktop' } as const

function choose(target: Editor) {
  if (remember.value) destination.value = target
  emit('choose', target)
}
</script>

<template>
  <Modal :title="t('open.title')" @close="emit('close')">
    <DesignSummary :doc="doc" :project="project.name" />
    <div class="choices">
      <button
        v-for="(icon, target) in icons"
        :key="target"
        class="row w-full"
        :aria-label="t(destinations[target])"
        :aria-describedby="'open-' + target"
        @click="choose(target)"
      >
        <Icon :name="icon" />
        <span class="mr-auto"
          >{{ t(destinations[target]) }}
          <small :id="'open-' + target">{{
            target === 'preview' ? t('open.previewHint') : t('open.desktopHint')
          }}</small>
        </span>
        <Icon name="next" />
      </button>
    </div>
    <label class="remember">
      <input v-model="remember" type="checkbox" />
      <Icon v-if="remember" name="check" />
      {{ t('open.remember') }}
    </label>
    <p v-if="remember" class="remember-hint">{{ t('open.rememberHint') }}</p>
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
.choices small {
  display: block;
  font-weight: 400;
  font-size: 13px;
  color: var(--muted);
}
.modal.panel .remember-hint {
  margin: -14px 0 0 28px;
  font-size: 13px;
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
