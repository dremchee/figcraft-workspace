<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import { labels, type Catalog, type Design } from './catalog'
import { designRole } from './preferences'
import { projectPath } from './paths'
import { t } from './i18n'
import Canvas from './Canvas.vue'
import ViewerHeader from './ViewerHeader.vue'
import Icon from './Icon.vue'

const props = defineProps<{ data: Catalog }>()
const emit = defineEmits<{ desktop: [doc: Design] }>()
const route = useRoute()
const current = computed(() => props.data.documents.find(d => d.id === route.params.id))
const project = computed(() => props.data.projects.find(p => p.id === current.value?.projectId))
const role = computed(() => designRole(current.value, project.value))
const preview = computed(() => route.name === 'view' || role.value === 'viewer')
const note = shallowRef('')
async function copy(id: string) {
  try {
    await navigator.clipboard.writeText(location.origin + '/view/' + id)
    note.value = t('share.copied')
  } catch {
    note.value = location.origin + '/view/' + id
  }
  setTimeout(() => {
    note.value = ''
  }, 3500)
}
</script>

<template>
  <div v-if="note" role="status" class="toast">{{ note }}</div>
  <main class="h-dvh flex flex-col">
    <ViewerHeader
      :back="project ? projectPath(project.id) : '/'"
      :title="current?.name || t('design.unavailable')"
      :preview="preview"
      :status="current && (preview ? t('viewer.readOnly') : t(labels[role]))"
    >
      <template v-if="current && project">
        <button class="icon" :aria-label="t('share.copyLink')" :title="t('share.copyLink')" @click="copy(current.id)">
          <Icon name="link" />
        </button>
        <span class="viewer-divider" aria-hidden="true" />
        <button
          class="viewer-desktop"
          :title="t('viewer.desktop')"
          :aria-label="t('viewer.desktop')"
          @click="emit('desktop', current)"
        >
          <Icon name="desktop" /><span>{{ t('viewer.desktopShort') }}</span>
        </button>
        <RouterLink
          v-if="preview && role !== 'viewer'"
          class="viewer-action btn primary"
          :to="'/edit/' + current.id"
          :aria-label="t('viewer.edit')"
          :title="t('viewer.web')"
        >
          <Icon name="web" /><span>{{ t('viewer.edit') }}</span>
        </RouterLink>
      </template>
    </ViewerHeader>
    <Canvas v-if="current" :id="current.id" :preview="preview" />
  </main>
</template>
