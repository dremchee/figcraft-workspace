<script setup lang="ts">
import { t, locale } from './i18n.ts'
import { computed, shallowRef } from 'vue'
import { Input } from '@ui-sdk/vue/input'
import type { Design, Project } from '@workspace/shared'
import { ago, timeOf } from './catalog'
import { cardHref } from './preferences'
import { useRouter } from 'vue-router'
import { projectPath } from './paths'
import Modal from './Modal.vue'
import Icon from './Icon.vue'
import Thumbnail from './Thumbnail.vue'

const props = defineProps<{ projects: Project[]; documents: Design[] }>()
const emit = defineEmits<{ close: []; open: [doc: Design] }>()
const router = useRouter()
const query = shallowRef('')
const term = computed(() => query.value.trim().toLocaleLowerCase(locale.value))
const matches = (name: string) => name.toLocaleLowerCase(locale.value).includes(term.value)
const folders = computed(() => props.projects.filter(p => matches(p.name)))
const results = computed(() =>
  props.documents.filter(d => matches(d.name) || folders.value.some(p => p.id === d.projectId)),
)
function href(doc: Design) {
  return cardHref(
    doc,
    props.projects.find(p => p.id === doc.projectId),
  )
}
function first() {
  const file = results.value[0]
  if (file) emit('open', file)
  else if (folders.value[0]) {
    emit('close')
    router.push(projectPath(folders.value[0].id))
  }
}
</script>
<template>
  <Modal :title="t('search.title')" search @close="$emit('close')">
    <template #search>
      <Icon name="search" />
      <Input
        v-model="query"
        :placeholder="t('search.hint')"
        :aria-label="t('search.designs')"
        autofocus
        @keydown.enter.prevent="first"
      />
    </template>
    <div class="results">
      <p v-if="folders.length">{{ t('nav.projects') }}</p>
      <RouterLink v-for="p in folders" :key="p.id" :to="projectPath(p.id)" class="row" @click.exact="emit('close')">
        <Icon name="folder" /><span class="truncate mr-auto">{{ p.name }}</span
        ><Icon name="next" />
      </RouterLink>
      <p v-if="results.length">{{ t('nav.designs') }}</p>
      <a v-for="d in results" :key="d.id" :href="href(d)" @click.exact.prevent="emit('open', d)" class="row">
        <span class="cover"
          ><Thumbnail :doc="d"><Icon name="grid" /></Thumbnail
        ></span>
        <div class="min-w-0">
          <div class="truncate">{{ d.name }}</div>
          <p class="truncate">{{ projects.find(p => p.id === d.projectId)?.name }} · {{ ago(timeOf(d)) }}</p>
        </div>
      </a>
      <p v-if="!results.length && !folders.length">{{ t('search.empty') }}</p>
    </div>
  </Modal>
</template>
