<script setup lang="ts">
import { RouterLink } from 'vue-router'
import Icon from './Icon.vue'

defineProps<{
  name: string
  detail?: string
  to?: string
  icon?: 'team' | 'folder' | 'mail'
  initial?: string
}>()
</script>

<template>
  <component :is="to ? RouterLink : 'div'" :to="to" class="workspace-row row">
    <span v-if="icon" class="row-icon"><Icon :name="icon" /></span>
    <span v-else class="avatar">{{ initial ?? name[0] }}</span>
    <div class="row-label">
      <strong class="truncate" :title="name">{{ name }}</strong>
      <p v-if="detail" class="truncate" :title="detail">{{ detail }}</p>
      <slot name="meta" />
    </div>
    <slot />
    <Icon v-if="to" class="row-next" name="next" />
  </component>
</template>
