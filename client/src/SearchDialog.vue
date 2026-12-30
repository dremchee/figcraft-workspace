<script setup lang="ts">
import { t, locale } from './i18n.ts'
import { computed, shallowRef, useTemplateRef, watch } from 'vue'
import { Input } from '@ui-sdk/vue/input'
import type { Design, Project } from '@workspace/shared'
import { ago, timeOf } from './catalog'
import { projectPath, viewPath } from './paths'
import Modal from './Modal.vue'
import Icon from './Icon.vue'
import Thumbnail from './Thumbnail.vue'

const props = defineProps<{ projects: Project[]; documents: Design[] }>()
const emit = defineEmits<{ close: []; open: [doc: Design] }>()
const query = shallowRef('')
const term = computed(() => query.value.trim().toLocaleLowerCase(locale.value))
const matches = (name: string) => name.toLocaleLowerCase(locale.value).includes(term.value)
const byId = computed(() => new Map(props.projects.map(p => [p.id, p])))
const folders = computed(() => props.projects.filter(p => matches(p.name)))
const results = computed(() => {
  const matchingProjects = new Set(folders.value.map(p => p.id))
  return props.documents.filter(d => matches(d.name) || matchingProjects.has(d.projectId))
})
const list = useTemplateRef('list')
const active = shallowRef(0)
const count = computed(() => folders.value.length + results.value.length)
watch([term, count], () => {
  active.value = 0
  if (list.value) list.value.scrollTop = 0
})

function keyboard(event: KeyboardEvent) {
  if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey || !count.value) return
  const options = list.value?.querySelectorAll<HTMLAnchorElement>('[role="option"]')
  if (!options) return
  if (event.key === 'Enter') {
    event.preventDefault()
    options[active.value]?.click()
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const delta = event.key === 'ArrowDown' ? 1 : -1
    active.value = (active.value + delta + count.value) % count.value
    options[active.value]?.scrollIntoView({ block: 'nearest' })
  }
}
</script>
<template>
  <Modal :title="t('search.title')" search @close="$emit('close')">
    <template #search>
      <Icon name="search" />
      <Input
        v-model="query"
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-controls="search-results"
        aria-expanded="true"
        :aria-activedescendant="count ? 'result-' + active : undefined"
        :placeholder="t('search.hint')"
        :aria-label="t('search.designs')"
        autofocus
        @keydown="keyboard"
      />
    </template>
    <div id="search-results" ref="list" class="results" role="listbox" :aria-label="t('search.title')">
      <p v-if="folders.length" role="presentation">{{ t('nav.projects') }}</p>
      <RouterLink
        v-for="(p, index) in folders"
        :key="p.id"
        :to="projectPath(p.id)"
        class="row"
        :id="'result-' + index"
        role="option"
        tabindex="-1"
        :aria-selected="index === active"
        @pointermove="active = index"
        @click.exact="emit('close')"
      >
        <span class="row-icon"><Icon name="folder" /></span><span class="truncate mr-auto">{{ p.name }}</span>
        <Icon class="row-next" name="next" />
      </RouterLink>
      <p v-if="results.length" role="presentation">{{ t('nav.designs') }}</p>
      <a
        v-for="(d, index) in results"
        :key="d.id"
        :href="viewPath(d.id)"
        :id="'result-' + (folders.length + index)"
        role="option"
        tabindex="-1"
        :aria-selected="folders.length + index === active"
        @pointermove="active = folders.length + index"
        @click.exact.prevent="emit('open', d)"
        class="row"
      >
        <span class="cover">
          <Thumbnail :doc="d" :refresh="false"><Icon name="grid" /></Thumbnail>
        </span>
        <div class="min-w-0">
          <div class="truncate">{{ d.name }}</div>
          <p class="truncate">{{ byId.get(d.projectId)?.name }} · {{ ago(timeOf(d)) }}</p>
        </div>
      </a>
      <p v-if="!count" role="status">{{ t('search.empty') }}</p>
    </div>
  </Modal>
</template>
