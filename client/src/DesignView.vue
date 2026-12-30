<script setup lang="ts">
import { computed, shallowRef, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import type { Catalog, Design } from './catalog'
import { projectPath, viewPath } from './paths'
import { t } from './i18n'
import Modal from './Modal.vue'
import Canvas from './Canvas.vue'
import ViewerHeader from './ViewerHeader.vue'
import Icon from './Icon.vue'

const props = defineProps<{ data: Catalog }>()
const emit = defineEmits<{ desktop: [doc: Design] }>()
const route = useRoute()
const current = computed(() => props.data.documents.find(d => d.id === route.params.id))
const project = computed(() => props.data.projects.find(p => p.id === current.value?.projectId))
const note = shallowRef('')
const manualLink = shallowRef('')
let timer: ReturnType<typeof setTimeout>
onUnmounted(() => clearTimeout(timer))
async function copy(id: string) {
  clearTimeout(timer)
  note.value = ''
  try {
    await navigator.clipboard.writeText(location.origin + viewPath(id))
    note.value = t('share.copied')
  } catch {
    manualLink.value = location.origin + viewPath(id)
    return
  }
  timer = setTimeout(() => {
    note.value = ''
  }, 3500)
}
</script>

<template>
  <div v-if="note" role="status" class="toast">{{ note }}</div>
  <Modal v-if="manualLink" :title="t('share.copyLink')" @close="manualLink = ''">
    <p>{{ t('errors.copy') }}</p>
    <input
      readonly
      :value="manualLink"
      :aria-label="t('share.memberLink')"
      autofocus
      @focus="($event.target as HTMLInputElement).select()"
    />
  </Modal>
  <main class="h-dvh flex flex-col">
    <ViewerHeader
      :back="project ? projectPath(project.id) : '/'"
      :title="current?.name || t('design.unavailable')"
      preview
      :status="current && t('viewer.readOnly')"
    >
      <template v-if="current && project">
        <button class="icon" :aria-label="t('share.copyLink')" :title="t('share.copyLink')" @click="copy(current.id)">
          <Icon name="link" />
        </button>
        <span class="viewer-divider" aria-hidden="true" />
        <button
          class="viewer-action btn primary"
          :title="t('viewer.desktop')"
          :aria-label="t('viewer.desktop')"
          @click="emit('desktop', current)"
        >
          <Icon name="desktop" /><span>{{ t('viewer.desktop') }}</span>
        </button>
      </template>
    </ViewerHeader>
    <Canvas v-if="current" :id="current.id" />
    <div v-else class="viewer-message flex-1">
      <h2>{{ t('errors.missing') }}</h2>
      <RouterLink class="btn primary" to="/">{{ t('nav.back') }}</RouterLink>
    </div>
  </main>
</template>
