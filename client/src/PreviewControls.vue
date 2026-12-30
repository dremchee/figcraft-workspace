<script setup lang="ts">
import WorkspaceSelect from './WorkspaceSelect.vue'
import { t } from './i18n.ts'
import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef } from 'vue'
import type { Camera, RenderMessage, View, ViewerInfo, ViewerSource } from './preview/types'

const props = defineProps<{ src?: string; engine?: ViewerSource }>()
const emit = defineEmits<{ fallback: []; chooseFile: []; document: [info: ViewerInfo] }>()
const frame = useTemplateRef('frame')
const surface = useTemplateRef('surface')
const pad = useTemplateRef('pad')
const error = shallowRef('')
const loading = shallowRef(true)
const ready = shallowRef(false)
const moving = shallowRef(false)
const native = shallowRef(false)
const sessionClosed = shallowRef(false)
const origin = location.origin.replace('127.0.0.1', 'localhost')
const src = props.src ? origin + props.src : undefined
const info = shallowRef<ViewerInfo>()
const pages = computed(() => info.value?.names.map((label, value) => ({ value, label })) ?? [])
let renderer: Worker | undefined
type Point = { x: number; y: number }
const pointers = new Map<number, Point>()
let camera: Camera
let initial: View
let view: View
// Combine gestures received while the overview is being decoded into one
// screen-space transform. Do not retain pointer events or replay old frames.
let pending = { x: 0, y: 0, scale: 1 }
let revision = 0
let timer: ReturnType<typeof setTimeout>
let worker: Worker | undefined
let port: MessagePort | undefined
let observer: ResizeObserver | undefined
let animation = 0
const timeout = setTimeout(
  () => {
    if (props.engine) return useNative()
    if (loading.value) emit('fallback')
    else if (!ready.value) useNative()
  },
  props.engine ? 90000 : 30000,
)

function send(message: RenderMessage, transfer: Transferable[] = []) {
  worker?.postMessage(message, transfer)
}
function viewport() {
  const box = pad.value!
  return { vw: box.clientWidth, vh: box.clientHeight, ratio: Math.min(2, devicePixelRatio) }
}
function closeSession() {
  sessionClosed.value = true
  error.value = t('errors.expired')
  loading.value = false
  useNative()
}
function useNative() {
  if (native.value && !error.value) return
  clearTimeout(timeout)
  renderer?.terminate()
  if (props.engine) loading.value = false
  worker?.terminate()
  worker = undefined
  observer?.disconnect()
  native.value = true
  moving.value = false
  clearTimeout(timer)
  if (props.engine && !error.value) {
    if (props.src && !ready.value) emit('fallback')
    else error.value = t('errors.render')
  }
}
function applyView(id: number, updated: View) {
  if (id !== revision || native.value) return
  view = updated
  if (!initial) initial = view
  camera = { cx: view.cx, cy: view.cy, zoom: view.zoom }
  moving.value = false
  flushPending()
}
function attach() {
  const channel = new MessageChannel()
  const ports = [channel.port2]
  port = channel.port1
  port.onmessage = ({ data }) => {
    switch (data.type) {
      case 'ready':
        loading.value = false
        break
      case 'display':
        applyView(data.id, data.view)
        break
      case 'document':
        info.value = data.info
        emit('document', data.info)
        break
      case 'native':
        useNative()
        break
      case 'failed':
        useNative()
        break
      case 'closed':
        closeSession()
        break
    }
  }
  try {
    const canvas = surface.value!.transferControlToOffscreen()
    worker = new Worker(new URL('./preview/paint.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      if (data.type !== 'decoded') return useNative()
      if (native.value || !pad.value) return
      if (props.engine) {
        if (data.overview && data.id === revision) initial = data.view
        applyView(data.id, data.view)
        if (data.id === revision) {
          loading.value = false
          schedulePaint()
        }
      }
      if (!ready.value) {
        clearTimeout(timeout)
        ready.value = true
        flushPending()
        schedulePaint()
        let width = pad.value!.clientWidth
        let height = pad.value!.clientHeight
        observer = new ResizeObserver(() => {
          if (!pad.value || (width === pad.value.clientWidth && height === pad.value.clientHeight)) return
          width = pad.value.clientWidth
          height = pad.value.clientHeight
          if (props.engine) schedulePaint()
          if (!moving.value) port?.postMessage({ id: ++revision, viewport: viewport() })
        })
        observer.observe(pad.value!)
      }
    }
    worker.onerror = useNative
    const images = new MessageChannel()
    send({ type: 'init', canvas, images: images.port1 }, [canvas, images.port1])
    ports.push(images.port2)
    if (props.engine) {
      renderer = new Worker('/viewer-engine.worker.js', { type: 'module' })
      renderer.onerror = useNative
      renderer.postMessage({ ...props.engine, viewport: viewport() }, ports)
      return
    }
  } catch {
    useNative()
    if (props.engine) return
  }
  frame.value!.contentWindow!.postMessage('workspace-preview', origin, ports)
}

function schedulePaint() {
  if (animation) return
  animation = requestAnimationFrame(() => {
    animation = 0
    if (!pad.value || !view || !camera) return
    const width = pad.value.clientWidth
    const height = pad.value.clientHeight
    const ratio = props.engine
      ? Math.min(viewport().ratio, 3072 / Math.max(width, height), Math.sqrt(6000000 / (width * height)))
      : Math.min(devicePixelRatio, 1.5, 2048 / Math.max(width, height))
    send({
      type: 'move',
      camera,
      width: Math.round(width * ratio),
      height: Math.round(height * ratio),
      density: props.engine ? ratio : (width / view.vw) * ratio,
    })
  })
}
function commit(cachedOnly = false) {
  if (!pointers.size && moving.value && !native.value)
    port?.postMessage({ id: revision, camera, viewport: viewport(), cachedOnly })
}
function flushPending() {
  if (!ready.value || !camera) return
  const { x, y, scale } = pending
  pending = { x: 0, y: 0, scale: 1 }
  if (x || y || scale !== 1) transform(x, y, scale)
}
function transform(x: number, y: number, factor = 1, anchor = { x: 0, y: 0 }) {
  if (!pad.value || native.value) return
  if (!ready.value || !camera) {
    const scale = Math.max(0.001, Math.min(256, pending.scale * factor))
    const ratio = scale / pending.scale
    pending = {
      x: (pending.x - anchor.x) * ratio + anchor.x + x,
      y: (pending.y - anchor.y) * ratio + anchor.y + y,
      scale,
    }
    return
  }
  const zoom = Math.min(256, Math.max(Math.min(0.001, initial.zoom), camera.zoom * factor))
  const unit = props.engine ? 1 : view.vw / pad.value.clientWidth
  const correction = unit * (1 / camera.zoom - 1 / zoom)
  camera = {
    cx: camera.cx + anchor.x * correction - (x * unit) / zoom,
    cy: camera.cy + anchor.y * correction - (y * unit) / zoom,
    zoom,
  }
  moving.value = true
  revision++
  schedulePaint()
  clearTimeout(timer)
  if (props.engine) {
    // Let cached zooms settle early. Only allow expensive raster work after 80ms.
    timer = setTimeout(() => {
      commit(true)
      timer = setTimeout(commit, 56)
    }, 24)
  } else timer = setTimeout(commit, 180)
}
function fit() {
  camera = { cx: initial.cx, cy: initial.cy, zoom: initial.zoom * Math.min(view.vw / initial.vw, view.vh / initial.vh) }
  transform(0, 0)
}
function selectPage(page: number) {
  if (loading.value || info.value?.active === page) return
  clearTimeout(timer)
  loading.value = true
  port?.postMessage({ id: ++revision, viewport: viewport(), page })
}
function retry() {
  location.reload()
}
function point(e: MouseEvent) {
  const r = pad.value!.getBoundingClientRect()
  return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }
}
function wheel(e: WheelEvent) {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? pad.value!.clientHeight : 1
  if (e.ctrlKey || e.metaKey) transform(0, 0, Math.exp(-e.deltaY * unit * 0.005), point(e))
  else if (e.shiftKey && !e.deltaX) transform(-e.deltaY * unit, 0)
  else transform(-e.deltaX * unit, -e.deltaY * unit)
}
function down(e: PointerEvent) {
  if (e.button > 1 || pointers.size >= 2) return
  pad.value!.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, point(e))
}
function move(e: PointerEvent) {
  const a = pointers.get(e.pointerId)
  if (!a) return
  const b = point(e)
  const other = [...pointers.values()].find(p => p !== a)
  if (other) {
    const length = (p: Point) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y))
    transform((b.x - a.x) / 2, (b.y - a.y) / 2, length(b) / length(a), {
      x: (a.x + other.x) / 2,
      y: (a.y + other.y) / 2,
    })
  } else transform(b.x - a.x, b.y - a.y)
  pointers.set(e.pointerId, b)
}
function up(e: PointerEvent) {
  if (!pointers.delete(e.pointerId) || pointers.size) return
  clearTimeout(timer)
  if (props.engine) commit()
  else timer = setTimeout(commit, 90)
}
onMounted(() => {
  if (props.engine) attach()
})
onUnmounted(() => {
  renderer?.terminate()
  clearTimeout(timeout)
  clearTimeout(timer)
  cancelAnimationFrame(animation)
  observer?.disconnect()
  port?.close()
  worker?.terminate()
})
</script>
<template>
  <iframe v-if="src && !engine && !error" ref="frame" :src="src" title="FigCraft Web" class="layer" @load="attach" />
  <canvas
    v-if="!native"
    ref="surface"
    aria-hidden="true"
    class="layer snapshot"
    :class="{ moving, standalone: engine }"
  />
  <template v-if="!native">
    <div
      ref="pad"
      class="surface-input"
      :class="{ pan: ready }"
      @wheel.prevent="wheel"
      @pointerdown="down"
      @pointermove="move"
      @lostpointercapture="up"
      @pointercancel="up"
      @pointerup="up"
      @dblclick="transform(0, 0, 2, point($event))"
    />
    <div v-if="!loading && !ready" role="status" class="zoom px-3">{{ t('viewer.zoomLoading') }}</div>
    <WorkspaceSelect
      v-if="info && info.pages > 1"
      variant="floating"
      class="absolute bottom-5 left-5 max-w-2/5"
      :label="t('viewer.page')"
      :model-value="info.active"
      :items="pages"
      :disabled="loading"
      @update:model-value="selectPage"
    />
    <div v-if="ready" class="zoom">
      <button :aria-label="t('viewer.zoomOut')" @click="transform(0, 0, 0.75)">−</button>
      <button @click="fit">{{ t('viewer.fit') }}</button>
      <button :aria-label="t('viewer.zoomIn')" @click="transform(0, 0, 4 / 3)">+</button>
    </div>
  </template>
  <div v-if="loading || error" class="layer viewer-message">
    <span role="status">{{ error || t('viewer.loading') }}</span>
    <button v-if="error && engine && src && ready && !sessionClosed" class="btn secondary" @click="emit('fallback')">
      {{ t('viewer.fallback') }}
    </button>
    <button v-if="error && engine && 'file' in engine" class="btn primary" @click="emit('chooseFile')">
      {{ t('viewer.choose') }}
    </button>
    <button v-else-if="error" class="btn primary" @click="retry">{{ t('viewer.reconnect') }}</button>
  </div>
</template>
<style scoped>
.layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
}
.snapshot {
  pointer-events: none;
  opacity: 0;
}
.snapshot.moving,
.snapshot.standalone {
  opacity: 1;
}
.surface-input {
  position: absolute;
  inset: 0;
  touch-action: none;
  cursor: grab;
  user-select: none;
  overscroll-behavior: none;
}
.pan:active {
  cursor: grabbing;
}
.zoom {
  position: absolute;
  bottom: 20px;
  right: 20px;
  display: flex;
  padding: 3px;
  border-radius: 10px;
  background: var(--menu);
  border: 1px solid var(--line);
  box-shadow: var(--popup-shadow);
}
.zoom button {
  padding: 6px 12px;
  border-radius: 7px;
}
.zoom button:hover {
  background: var(--soft);
}
</style>
