<script setup lang="ts">
import { t, locale } from './i18n.ts'
import { shallowRef } from 'vue'
import ViewerHeader from './ViewerHeader.vue'
import Icon from './Icon.vue'
import PreviewControls from './PreviewControls.vue'
import type { ViewerInfo } from './preview/types'

let sequence = 0
const file = shallowRef<File>()
const info = shallowRef<ViewerInfo>()
const page = new URLSearchParams(location.search).get('page') || undefined
function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const next = input.files?.[0]
  if (!next) return
  sequence++
  file.value = next
  info.value = undefined
  input.value = ''
}
</script>
<template>
  <main class="h-dvh flex flex-col">
    <ViewerHeader
      back="/"
      :title="file?.name || t('viewer.local')"
      :status="info && t('viewer.nodes', { n: info.nodes.toLocaleString(locale) })"
    >
      <label class="viewer-action btn primary cursor-pointer focus-within:ring" :title="t('viewer.choose')">
        <Icon name="folder" /><span>{{ t('viewer.choose') }}</span>
        <input
          type="file"
          :aria-label="t('viewer.choose')"
          accept=".figcraft"
          class="sr-only"
          style="width: 1px; min-height: 1px; padding: 0"
          @change="choose"
        />
      </label>
    </ViewerHeader>
    <div v-if="file" class="relative flex-1 overflow-hidden bg-neutral-900">
      <PreviewControls :key="sequence" :engine="{ file, page }" @document="info = $event" />
    </div>
    <div v-else class="grid flex-1 place-content-center gap-3 text-center px-6">
      <h1>{{ t('viewer.title') }}</h1>
      <p>{{ t('viewer.hint') }}</p>
    </div>
  </main>
</template>
