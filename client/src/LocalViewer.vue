<script setup lang="ts">
import { t, locale } from './i18n.ts'
import { shallowRef, useTemplateRef } from 'vue'
import ViewerHeader from './ViewerHeader.vue'
import Icon from './Icon.vue'
import PreviewControls from './PreviewControls.vue'
import type { ViewerInfo } from './preview/types'

const picker = useTemplateRef('picker')
const error = shallowRef('')
let sequence = 0
const file = shallowRef<File>()
const info = shallowRef<ViewerInfo>()
const page = new URLSearchParams(location.search).get('page') || undefined
function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const next = input.files?.[0]
  if (!next) return
  input.value = ''
  if (!/\.figcraft$/i.test(next.name)) {
    error.value = t('errors.extension')
    return
  }
  error.value = ''
  sequence++
  file.value = next
  info.value = undefined
}
</script>
<template>
  <main class="h-dvh flex flex-col">
    <ViewerHeader
      back="/"
      :title="file?.name || t('viewer.local')"
      :status="info && t('viewer.nodes', { n: info.nodes.toLocaleString(locale) })"
    >
      <button
        v-if="file"
        class="viewer-action btn primary"
        :aria-label="t('viewer.choose')"
        :title="t('viewer.choose')"
        @click="picker?.click()"
      >
        <Icon name="folder" /><span>{{ t('viewer.choose') }}</span>
      </button>
    </ViewerHeader>
    <input ref="picker" hidden type="file" :aria-label="t('viewer.choose')" accept=".figcraft" @change="choose" />
    <p v-if="error && file" class="text-center" role="alert">{{ error }}</p>
    <div v-if="file" class="relative flex-1 overflow-hidden bg-[var(--bg)]">
      <PreviewControls
        :key="sequence"
        :engine="{ file, page }"
        @document="info = $event"
        @choose-file="picker?.click()"
      />
    </div>
    <div v-else class="empty flex-1 px-6">
      <Icon name="folder" />
      <h2>{{ t('viewer.title') }}</h2>
      <p>{{ t('viewer.hint') }}</p>
      <button class="btn primary" @click="picker?.click()">{{ t('viewer.choose') }}</button>
      <p v-if="error" role="alert">{{ error }}</p>
    </div>
  </main>
</template>
