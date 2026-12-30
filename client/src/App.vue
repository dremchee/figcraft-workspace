<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue'
import { onBeforeRouteUpdate, useRoute } from 'vue-router'
import { editorDestination } from '@workspace/shared'
import { t } from './i18n'
import { designRole } from './preferences'
import AuthPanel from './AuthPanel.vue'
import Modal from './Modal.vue'
import Thumbnail from './Thumbnail.vue'
import Icon from './Icon.vue'
import { invite, message, request, type Catalog, type Design } from './catalog'

const route = useRoute()
const data = shallowRef<Catalog>()
const ready = shallowRef(false)
const error = shallowRef('')
const folder = computed(() => data.value?.projects.find(p => p.id === selected.value?.projectId))
const selected = shallowRef<Design>()
const desktopUrl = shallowRef('')
const desktopError = shallowRef('')
let revision = 0
async function refresh() {
  const id = ++revision
  try {
    const catalog = await request<Catalog | { user: null }>()
    if (id !== revision) return
    data.value = catalog.user ? catalog : undefined
    ready.value = true
    error.value = ''
  } catch (e) {
    if (id === revision) error.value = message(e)
  }
}
onMounted(refresh)
onBeforeRouteUpdate(async to => {
  selected.value = undefined
  desktopUrl.value = ''
  // A notification can open a newly granted design or one with a changed role.
  if (to.name !== 'settings' && to.name !== 'profile') await refresh()
})
async function logout() {
  try {
    const { pending } = await request<{ pending: number }>({ action: 'logout' })
    if (pending) window.alert(t('session.retry'))
    location.reload()
  } catch (e) {
    error.value = message(e)
  }
}
async function desktop(doc: Design) {
  selected.value = doc
  desktopError.value = desktopUrl.value = ''
  try {
    const grant = await invite(doc.id, 'desktop')
    if (selected.value !== doc) return
    desktopUrl.value = editorDestination('desktop', grant.joinUrl)
    location.assign(desktopUrl.value)
  } catch (e) {
    if (selected.value === doc) desktopError.value = message(e)
  }
}

function closeDesktopDialog() {
  selected.value = undefined
  desktopUrl.value = ''
}
</script>

<template>
  <main v-if="error" class="login">
    <div class="panel">
      <h2>{{ error }}</h2>
      <a class="btn" href="/">{{ t('nav.home') }}</a>
    </div>
  </main>
  <main v-else-if="!ready" class="login">{{ t('common.loading') }}</main>
  <RouterView v-else v-slot="{ Component }">
    <component
      v-if="route.name === 'invite'"
      :is="Component"
      :key="route.fullPath"
      :user="data?.user"
      @logout="logout"
    />
    <AuthPanel v-else-if="!data" @logout="logout" />
    <component v-else-if="route.name === 'viewer'" :is="Component" :key="route.fullPath" />
    <component
      v-else
      :is="Component"
      :key="route.fullPath"
      :data="data"
      @logout="logout"
      @refresh="refresh"
      @desktop="desktop"
    />
  </RouterView>
  <Modal
    v-if="selected"
    :title="desktopError ? t('viewer.desktopError') : t('viewer.launch')"
    @close="closeDesktopDialog"
  >
    <div class="row">
      <span class="cover mini"
        ><Thumbnail :doc="selected"><Icon name="grid" /></Thumbnail
      ></span>
      <div class="min-w-0">
        <strong>{{ selected.name }}</strong>
        <p>{{ folder?.name }}</p>
      </div>
    </div>
    <p v-if="desktopError" role="alert">{{ desktopError }}</p>
    <p v-else>{{ t('viewer.confirm') }}</p>
    <div class="row justify-end">
      <a v-if="desktopUrl" :href="desktopUrl" class="link">{{ t('viewer.again') }}</a>
      <button v-else-if="desktopError" class="link" @click="desktop(selected)">{{ t('common.retry') }}</button>
      <RouterLink
        class="btn primary"
        :to="(designRole(selected, folder) === 'viewer' ? '/view/' : '/edit/') + selected.id"
        >{{ t('viewer.web') }}</RouterLink
      >
    </div>
  </Modal>
</template>
