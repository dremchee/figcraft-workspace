<script setup lang="ts">
import { t } from './i18n.ts'
import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { editorDestination } from '@workspace/shared'
import PreviewControls from './PreviewControls.vue'
import { invite, type Grant } from './catalog'

const props = defineProps<{ id: string; preview: boolean; pass?: Grant }>()
const canPaint =
  typeof Worker !== 'undefined' &&
  typeof OffscreenCanvas !== 'undefined' &&
  !!HTMLCanvasElement.prototype.transferControlToOffscreen
const useWorker =
  canPaint &&
  typeof WebAssembly !== 'undefined' &&
  typeof DecompressionStream !== 'undefined' &&
  new URLSearchParams(location.search).get('engine') !== 'web'
const engine = shallowRef<{ link: string }>()
const frame = ref<HTMLIFrameElement>()
const src = ref('')
const error = ref('')
const loading = ref(true)
const isolated = ref(location.hostname === '127.0.0.1' && canPaint)
function execute(name: string, params: Record<string, unknown>) {
  return (frame.value!.contentWindow as Window & { figcraft: Engine }).figcraft.execute(name, params)
}
interface Engine {
  execute(name: string, args: Record<string, unknown>): Promise<{ status: string }>
}

async function connect() {
  const grant = props.pass ?? (await invite(props.id, props.preview ? 'preview' : 'web'))

  if (props.preview) {
    if (grant.access !== 'view') throw Error('Read-only invitation required')
    if (useWorker) engine.value = { link: grant.joinUrl }
  }
  // The standard #join entry asks again before opening a file in the full editor.
  src.value = props.preview
    ? editorDestination('preview', grant.joinUrl).replace('#', '?control#')
    : '/figcraft/?control'
  if (props.preview && (engine.value || isolated.value)) {
    loading.value = false
    return
  }
  let joined = false
  while (loading.value) {
    await new Promise(resolve => setTimeout(resolve, 200))
    const win = frame.value?.contentWindow as (Window & { figcraft?: Engine }) | null
    if (!win?.figcraft) continue
    if (!props.preview && !joined) {
      await win.figcraft.execute('collab.join', { link: grant.joinUrl })
      joined = true
    }
    const { status } = await win.figcraft.execute('collab.peers', {})
    if (status === 'live') loading.value = false
    if (status === 'failed') throw Error()
  }
}

function fallback() {
  // Reuse the same view grant. A transferred canvas cannot be attached twice.
  if (engine.value) {
    engine.value = undefined
    if (isolated.value) return
  } else isolated.value = false
  monitor = setTimeout(checkPreview, 6000)
}
function retry() {
  location.reload()
}
let monitor: ReturnType<typeof setTimeout>
let stopped = false
async function checkPreview() {
  if (stopped || error.value) return
  try {
    const { status } = await execute('collab.peers', {})
    if (status === 'failed' || status === 'off') {
      error.value = t('errors.expired')
      return
    }
  } catch {
    error.value = t('errors.disconnected')
    return
  }
  if (!stopped) monitor = setTimeout(checkPreview, 4000)
}
onUnmounted(() => {
  stopped = true
  loading.value = false
  clearTimeout(monitor)
})

onMounted(async () => {
  const timeout = setTimeout(() => {
    loading.value = false
    error.value = t('errors.viewerTimeout')
  }, 120000)
  try {
    await connect()
    if (props.preview && !engine.value && !isolated.value && !stopped) monitor = setTimeout(checkPreview, 4000)
  } catch {
    loading.value = false
    error.value = t('errors.connect')
  } finally {
    clearTimeout(timeout)
  }
})
</script>
<template>
  <div class="relative flex-1 overflow-hidden bg-neutral-900">
    <PreviewControls
      v-if="preview && (engine || isolated) && src && !error"
      :key="engine ? 'worker' : 'web'"
      :src="src"
      :engine="engine"
      @fallback="fallback"
    />
    <iframe
      v-else-if="src && !error"
      ref="frame"
      :src="src"
      title="FigCraft Web"
      class="absolute inset-0 w-full h-full border-0"
      allow="clipboard-read; clipboard-write; fullscreen"
    />
    <div
      v-if="loading || error"
      class="absolute inset-0 grid place-content-center bg-[var(--bg)] text-[color:var(--text)] text-center gap-4"
    >
      <span role="status">{{ error || t('viewer.loading') }}</span>
      <button v-if="error" class="btn" @click="retry">{{ t('viewer.reconnect') }}</button>
    </div>
  </div>
</template>
