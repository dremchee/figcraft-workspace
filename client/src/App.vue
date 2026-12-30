<script setup lang="ts">
import DesignSummary from './DesignSummary.vue'
import ModalActions from './ModalActions.vue'
import { computed, onMounted, shallowRef } from 'vue'
import { onBeforeRouteUpdate, useRoute } from 'vue-router'
import { editorDestination } from '@workspace/shared'
import { t } from './i18n'
import { viewPath } from './paths'
import AuthPanel from './AuthPanel.vue'
import Modal from './Modal.vue'
import { invite, message, request, type Catalog, type Design } from './catalog'

const route = useRoute()
const data = shallowRef<Catalog>()
const ready = shallowRef(false)
const closingSessions = shallowRef(false)
const error = shallowRef('')
const folder = computed(() => data.value?.projects.find(p => p.id === selected.value?.projectId))
const selected = shallowRef<Design>()
const desktopUrl = shallowRef('')
const desktopError = shallowRef('')
let revision = 0
async function refresh() {
  if (error.value) {
    ready.value = false
    error.value = ''
  }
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
    if (pending) {
      // Hide the signed-out catalog while the user reads the revocation notice.
      selected.value = undefined
      data.value = undefined
      closingSessions.value = true
      return
    }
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

function finishLogout() {
  location.reload()
}

function closeDesktopDialog() {
  selected.value = undefined
  desktopUrl.value = ''
}
</script>

<template>
  <Modal v-if="closingSessions" :title="t('auth.signOutAccount')" @close="finishLogout">
    <p role="status">{{ t('session.retry') }}</p>
    <button class="btn primary" @click="finishLogout">{{ t('common.close') }}</button>
  </Modal>
  <main v-else-if="error" class="login">
    <div class="panel message">
      <h2 role="alert">{{ error }}</h2>
      <button class="btn primary" @click="refresh">{{ t('common.retry') }}</button>
      <a v-if="route.fullPath !== '/'" class="btn secondary" href="/">{{ t('nav.home') }}</a>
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
    <DesignSummary :doc="selected" :project="folder?.name" refresh />
    <p v-if="desktopError" role="alert">{{ desktopError }}</p>
    <p v-else>{{ t('viewer.confirm') }}</p>
    <ModalActions>
      <template #secondary>
        <a v-if="desktopUrl" :href="desktopUrl" class="btn secondary">{{ t('viewer.again') }}</a>
        <button v-else-if="desktopError" class="btn secondary" @click="desktop(selected)">
          {{ t('common.retry') }}
        </button>
      </template>
      <RouterLink v-if="route.path !== viewPath(selected.id)" class="btn primary" :to="viewPath(selected.id)">{{
        t('viewer.preview')
      }}</RouterLink>
      <button v-else class="btn primary" @click="closeDesktopDialog">{{ t('common.close') }}</button>
    </ModalActions>
  </Modal>
</template>
