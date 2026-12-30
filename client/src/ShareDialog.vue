<script setup lang="ts">
import ModalActions from './ModalActions.vue'
import DesignSummary from './DesignSummary.vue'
import FileAccess from './FileAccess.vue'
import WorkspaceSelect from './WorkspaceSelect.vue'
import { t } from './i18n.ts'
import { shallowRef, computed, nextTick } from 'vue'
import { renderSVG } from 'uqr'
import type { Catalog, Design } from '@workspace/shared'
import { date, message, request } from './catalog'
import Modal from './Modal.vue'

const props = defineProps<{ doc: Design; canShare: boolean; data: Catalog }>()
const emit = defineEmits<{ close: []; refresh: [] }>()
const audience = shallowRef('members')
const audiences = computed(() => [
  { value: 'members', label: t('share.members') },
  ...(props.canShare ? [{ value: 'guest', label: t('share.anyone') }] : []),
])
const hours = shallowRef(24)
const durations = computed(() => [
  { value: 1, label: t('share.hour') },
  { value: 24, label: t('share.day') },
  { value: 168, label: t('share.week') },
])
const busy = shallowRef(false)
const error = shallowRef('')
const copied = shallowRef(false)
const revoking = shallowRef<string>()
type GuestLink = { id: string; url: string }
const link = shallowRef<GuestLink>()
const passes = computed(() => props.data.guests.filter(g => g.fileId === props.doc.id))
const url = computed(() => (audience.value === 'members' ? location.origin + '/view/' + props.doc.id : link.value?.url))
const qr = computed(() => {
  if (!url.value) return
  const svg = renderSVG(url.value, { ecc: 'M', border: 4, pixelSize: 1 })
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
})
const local = computed(() => url.value && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url.value).hostname))

async function guest(id?: string) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  copied.value = false
  try {
    if (id) {
      await request({ action: 'unshare', id })
      if (link.value?.id === id) link.value = undefined
      revoking.value = undefined
    } else {
      link.value = await request<GuestLink>({ action: 'share', fileId: props.doc.id, hours: hours.value })
    }
    emit('refresh')
  } catch (e) {
    error.value = message(e)
  } finally {
    busy.value = false
  }
}
async function copy() {
  if (!url.value) return
  error.value = ''
  try {
    await navigator.clipboard.writeText(url.value)
    copied.value = true
  } catch {
    error.value = t('errors.copy')
  }
}

async function confirmRevoke(id: string, event: MouseEvent) {
  const row = (event.currentTarget as HTMLElement).closest('.guest-link')
  revoking.value = id
  error.value = ''
  await nextTick()
  row?.querySelector<HTMLButtonElement>('.modal-actions .secondary')?.focus({ preventScroll: true })
  row?.scrollIntoView({ block: 'nearest' })
}

function resetFeedback() {
  revoking.value = undefined
  copied.value = false
  error.value = ''
}
</script>
<template>
  <Modal :title="t('share.title')" :busy="busy" @close="emit('close')">
    <DesignSummary :doc="doc" :project="data.projects.find(p => p.id === doc.projectId)?.name" />
    <FileAccess v-if="canShare && data.fileGrants" :doc="doc" :data="data" @refresh="emit('refresh')" />
    <WorkspaceSelect
      v-if="canShare"
      v-model="audience"
      :label="t('share.audience')"
      :items="audiences"
      :disabled="busy"
      @update:model-value="resetFeedback"
    />
    <strong v-else>{{ t('share.members') }}</strong>
    <p v-if="audience === 'members'">{{ t('share.memberHint') }}</p>
    <template v-else>
      <p>{{ t('share.guestHint') }}</p>
      <WorkspaceSelect v-if="!link" v-model="hours" :label="t('share.duration')" :items="durations" :disabled="busy" />
      <button v-if="!link" class="btn primary w-full" :disabled="busy" @click="guest()">{{ t('share.create') }}</button>
    </template>
    <template v-if="url">
      <input
        :value="url"
        readonly
        :aria-label="audience === 'members' ? t('share.memberLink') : t('share.guestLink')"
        @focus="($event.target as HTMLInputElement).select()"
      />
      <button class="btn primary w-full" aria-live="polite" :disabled="busy" @click="copy">
        {{ copied ? t('common.copied') : t('share.copyView') }}
      </button>
      <div class="row share-qr">
        <img :src="qr" :alt="audience === 'members' ? t('share.memberQr') : t('share.guestQr')" />
        <div>
          <strong>{{ t('share.qr') }}</strong>
          <p v-if="local">{{ t('share.local') }}</p>
          <p v-else>{{ t('share.scan') }}</p>
          <a class="btn secondary" :href="qr" :download="`qr-${doc.id}-${audience}.svg`">{{ t('share.download') }}</a>
        </div>
      </div>
    </template>
    <section v-if="canShare && passes.length" class="guest-links">
      <strong>{{ t('share.activeLinks') }} · {{ passes.length }}</strong>
      <div v-for="pass in passes" :key="pass.id" class="guest-link">
        <div class="row justify-between">
          <p>{{ t('share.expires', { date: date.format(new Date(pass.expiresAt)) }) }}</p>
          <button
            v-if="revoking !== pass.id"
            class="btn secondary"
            :disabled="busy"
            @click="confirmRevoke(pass.id, $event)"
          >
            {{ t('common.revoke') }}
          </button>
        </div>
        <template v-if="revoking === pass.id">
          <p class="danger">{{ t('share.revokeHint') }}</p>
          <ModalActions :busy="busy" @cancel="resetFeedback">
            <button type="button" class="btn destructive" :disabled="busy" @click="guest(pass.id)">
              {{ t('common.revoke') }}
            </button>
          </ModalActions>
        </template>
      </div>
    </section>
    <p v-if="error" role="alert">{{ error }}</p>
  </Modal>
</template>
<style scoped>
.guest-links {
  display: grid;
  gap: 12px;
  padding-top: 18px;
  border-top: 1px solid var(--line);
}
.guest-link {
  scroll-margin-block: 16px;
}
.guest-link .btn {
  flex-shrink: 0;
}
.guest-link .danger {
  margin-block: 8px 12px;
}
.share-qr {
  gap: 18px;
  border-top: 1px solid var(--line);
  padding-top: 18px;
}
.share-qr img {
  flex: none;
  width: min(164px, 42vw);
  aspect-ratio: 1;
  border-radius: 10px;
  background: white;
  outline: 1px solid var(--line);
}
.share-qr p {
  margin: 4px 0 10px;
}
@media (max-width: 360px) {
  .share-qr {
    gap: 12px;
  }
  .share-qr img {
    width: 40vw;
  }
}
</style>
