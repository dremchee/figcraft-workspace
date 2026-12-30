<script setup lang="ts">
import type { Design } from '@workspace/shared'
import Icon from './Icon.vue'
import Thumbnail from './Thumbnail.vue'

defineProps<{ doc: Design; project?: string; refresh?: boolean }>()
</script>

<template>
  <div class="row identity">
    <span class="cover mini">
      <Thumbnail :doc="doc" :refresh="refresh"><Icon name="grid" /></Thumbnail>
    </span>
    <div class="row-label min-w-0">
      <strong class="truncate" :title="doc.name">{{ doc.name }}</strong>
      <p v-if="project" class="truncate" :title="project">{{ project }}</p>
    </div>
  </div>
</template>
