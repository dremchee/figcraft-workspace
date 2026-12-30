<script lang="ts">
import { shallowReactive } from 'vue'
import type { Design } from '@workspace/shared'

// Share refreshed previews with search and dialogs only for this catalog snapshot.
const previews = shallowReactive(new WeakMap<Design, string | null>())
</script>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { refreshThumbnail } from './api'

const props = withDefaults(defineProps<{ doc: Design; refresh?: boolean }>(), { refresh: true })
const src = computed(() => (previews.has(props.doc) ? previews.get(props.doc) : props.doc.thumbnail))
watch(
  () => props.doc,
  async (doc, _, cleanup) => {
    if (!props.refresh) return
    const controller = new AbortController()
    cleanup(() => controller.abort())
    try {
      const thumbnail = await refreshThumbnail(doc.id, controller.signal)
      if (!controller.signal.aborted) previews.set(doc, thumbnail)
    } catch {
      /* Leave the saved preview in place while offline. */
    }
  },
  { immediate: true },
)
</script>
<template>
  <img v-if="src" :key="src" :src="src" alt="" loading="lazy" @error="previews.set(doc, null)" />
  <slot v-else />
</template>
