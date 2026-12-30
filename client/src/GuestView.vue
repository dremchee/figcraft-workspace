<script setup lang="ts">
import { shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { message, request, type Grant } from './catalog'
import { t } from './i18n'
import Canvas from './Canvas.vue'
import ViewerHeader from './ViewerHeader.vue'

const route = useRoute()
const pass = shallowRef<Grant & { name: string }>()
const error = shallowRef('')
watch(
  () => route.hash,
  async (hash, _, cleanup) => {
    let active = true
    cleanup(() => {
      active = false
    })
    pass.value = undefined
    error.value = ''
    try {
      const grant = await request<Grant & { name: string }>({ action: 'guest', token: hash.slice(1) })
      if (active) pass.value = grant
    } catch (e) {
      if (active) error.value = message(e)
    }
  },
  { immediate: true },
)
</script>

<template>
  <main v-if="pass" class="h-dvh flex flex-col">
    <ViewerHeader :title="pass.name" :status="t('viewer.guest')" preview />
    <Canvas id="" :pass="pass" />
  </main>
  <main v-else-if="error" class="login">
    <div class="panel message">
      <h2>{{ error }}</h2>
      <RouterLink class="btn primary" to="/">{{ t('nav.home') }}</RouterLink>
    </div>
  </main>
  <main v-else class="login">{{ t('common.loading') }}</main>
</template>
