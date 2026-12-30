<script setup lang="ts">
import { shallowRef, watch } from 'vue'
import { refreshThumbnail } from './api'
import type { Design } from '@workspace/shared'

const props = defineProps<{ doc: Design }>()
const src = shallowRef<string | null>(null)
watch(
  () => props.doc,
  async (doc, _, cleanup) => {
    src.value = doc.thumbnail
    const controller = new AbortController()
    cleanup(() => controller.abort())
    try {
      const thumbnail = await refreshThumbnail(doc.id, controller.signal)
      if (!controller.signal.aborted) src.value = thumbnail
    } catch {
      /* Leave the saved preview in place while offline. */
    }
  },
  { immediate: true },
)
</script>
<template>
  <img v-if="src" :key="src" :src="src" alt="" loading="lazy" @error="src = null" />
  <slot v-else />
</template>
