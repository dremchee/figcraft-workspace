<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Popover, PopoverClose, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/vue/popover'
import type { WorkspaceNotification } from '@workspace/shared'
import { notifications, request } from './api'
import { ago, date, labels } from './catalog'
import { t } from './i18n'
import { membersPath, projectPath } from './paths'
import Icon from './Icon.vue'

const props = defineProps<{ userId: string }>()
const emit = defineEmits<{ refresh: [] }>()
const router = useRouter()
const open = shallowRef(false)
const unreadOnly = shallowRef(false)
const unread = shallowRef(0)
const items = shallowRef<WorkspaceNotification[]>()
const failed = shallowRef(false)
const saving = shallowRef(false)
const visible = computed(() => items.value?.filter(item => !unreadOnly.value || !item.read) ?? [])
const icons = {
  joined: 'members',
  granted: 'folder',
  changed: 'profile',
  revoked: 'folder',
  removed: 'team',
  promoted: 'team',
  demoted: 'team',
  ownership: 'team',
  fileChanged: 'file',
  fileRevoked: 'file',
} as const satisfies Record<WorkspaceNotification['kind'], string>
function title(item: WorkspaceNotification) {
  return item.kind === 'joined'
    ? t('notifications.joined', { member: item.member ?? '' })
    : t(`notifications.${item.kind}`)
}

let pending: AbortController | undefined
let timer: ReturnType<typeof setInterval>
async function refresh() {
  if (document.hidden || saving.value) return
  pending?.abort()
  const controller = (pending = new AbortController())
  try {
    const feed = await notifications(open.value, controller.signal)
    if (controller.signal.aborted) return
    if (feed.userId !== props.userId) return location.reload()
    unread.value = feed.unread
    items.value = feed.items
    failed.value = false
  } catch {
    if (!controller.signal.aborted) {
      items.value = undefined
      failed.value = true
    }
  }
}
watch(open, shown => {
  if (shown && !saving.value) {
    unreadOnly.value = false
    items.value = undefined
    failed.value = false
    refresh()
  }
})
onMounted(() => {
  refresh()
  timer = setInterval(refresh, 30000)
  document.addEventListener('visibilitychange', refresh)
})
onUnmounted(() => {
  pending?.abort()
  clearInterval(timer)
  document.removeEventListener('visibilitychange', refresh)
})

async function mark(item?: WorkspaceNotification) {
  if (saving.value || !items.value) return false
  const ids = items.value.filter(n => !n.read && (!item || n.id === item.id)).map(n => n.id)
  if (!ids.length) return true
  saving.value = true
  pending?.abort()
  try {
    await request({ action: 'readNotifications', ids })
    failed.value = false
    items.value = items.value.map(n => (ids.includes(n.id) ? { ...n, read: true } : n))
    unread.value = items.value.filter(n => !n.read).length
    return true
  } catch {
    failed.value = true
    return false
  } finally {
    saving.value = false
  }
}
async function visit(item: WorkspaceNotification) {
  if (!(await mark(item)) || !open.value) return
  const path = item.fileId
    ? '/view/' + encodeURIComponent(item.fileId)
    : !item.projectId
      ? null
      : item.kind === 'joined'
        ? membersPath(item.projectId)
        : projectPath(item.projectId)
  if (!path) return
  open.value = false
  if (router.currentRoute.value.path === path) emit('refresh')
  else await router.push(path)
}
</script>

<template>
  <Popover v-model:open="open" presentation="auto">
    <PopoverTrigger class="icon bell" :aria-label="t('notifications.title')" :title="t('notifications.title')">
      <Icon name="bell" />
      <span v-if="unread" class="badge" aria-live="polite">{{ unread > 99 ? '99+' : unread }}</span>
    </PopoverTrigger>
    <PopoverContent class="popup inbox" align="end" :side-offset="10">
      <div class="row heading">
        <PopoverTitle class="mr-auto">{{ t('notifications.title') }}</PopoverTitle>
        <button
          v-if="unread && items"
          type="button"
          class="icon"
          :title="t('notifications.markAll')"
          :aria-label="t('notifications.markAll')"
          :disabled="saving"
          @click="mark()"
        >
          <Icon name="checks" />
        </button>
        <PopoverClose class="icon" :aria-label="t('common.close')"><Icon name="close" /></PopoverClose>
      </div>
      <div class="filters">
        <button :aria-pressed="!unreadOnly" @click="unreadOnly = false">{{ t('notifications.all') }}</button>
        <button :aria-pressed="unreadOnly" @click="unreadOnly = true">
          {{ t('notifications.unread') }}{{ unread ? ' ' + unread : '' }}
        </button>
      </div>
      <div v-if="failed" class="feedback" role="alert">
        {{ t('errors.action') }} <button class="link" @click="refresh">{{ t('common.retry') }}</button>
      </div>
      <div v-else-if="!items" class="feedback">{{ t('common.loading') }}</div>
      <div v-else-if="!visible.length" class="feedback">
        <Icon :name="unreadOnly ? 'checks' : 'bell'" />
        {{ t(unreadOnly ? 'notifications.caughtUp' : 'notifications.empty') }}
      </div>
      <ul v-else>
        <li v-for="item in visible" :key="item.id" :class="{ fresh: !item.read }">
          <button
            class="entry"
            :disabled="saving || (!item.projectId && !item.fileId && item.read)"
            @click="visit(item)"
          >
            <span class="symbol"><Icon :name="icons[item.kind]" /></span>
            <span class="body">
              <strong>{{ title(item) }}</strong>
              <span
                >{{ item.team }}<template v-if="item.project"> / {{ item.project }}</template
                ><template v-if="item.design"> / {{ item.design }}</template></span
              >
              <span
                ><template v-if="item.role">{{ t(labels[item.role]) }} · </template
                ><time :datetime="item.createdAt" :title="date.format(new Date(item.createdAt))">{{
                  ago(item.createdAt)
                }}</time></span
              >
            </span>
          </button>
          <button
            v-if="!item.read"
            class="icon mark"
            :disabled="saving"
            :title="t('notifications.mark')"
            :aria-label="t('notifications.mark')"
            @click="mark(item)"
          >
            <Icon name="check" />
          </button>
        </li>
      </ul>
    </PopoverContent>
  </Popover>
</template>

<style scoped>
.bell {
  position: relative;
}
.bell[aria-expanded='true'],
.inbox .icon:hover {
  background: var(--soft);
}
.badge {
  position: absolute;
  top: -2px;
  right: -3px;
  padding: 0 4px;
  min-width: 17px;
  line-height: 17px;
  font-size: 11px;
  font-weight: 600;
  border-radius: 12px;
  color: var(--on-accent);
  background: var(--accent);
  box-shadow: 0 0 0 2px var(--bg);
}
.inbox {
  padding: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.inbox:not([data-presentation='sheet']) {
  width: min(392px, 92vw);
}
.inbox[data-presentation='sheet'] {
  padding: 10px 0 max(12px, env(safe-area-inset-bottom));
}
.inbox[data-presentation='sheet']::before {
  flex: none;
  margin-bottom: 4px;
}
.heading {
  gap: 3px;
  padding: 10px 10px 4px 16px;
  font-size: 16px;
  font-weight: 600;
}
.heading .icon {
  color: var(--secondary);
}
.filters {
  display: flex;
  gap: 4px;
  padding: 2px 12px 10px;
  border-bottom: 1px solid var(--line);
  font-size: 13px;
}
.filters button {
  padding: 6px 10px;
  border-radius: 7px;
  color: var(--muted);
}
.filters [aria-pressed='true'] {
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 500;
}
.feedback {
  display: grid;
  justify-items: center;
  gap: 10px;
  color: var(--muted);
  padding: 40px 16px;
  text-align: center;
}
.feedback svg {
  width: 26px;
  height: 26px;
}
.inbox ul {
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 6px;
}
li {
  display: flex;
  align-items: center;
  border-radius: 8px;
  padding-right: 6px;
}
li:has(button:enabled):is(:hover, :focus-within) {
  background: color-mix(in srgb, var(--text) 10%, var(--menu));
}
.entry {
  display: flex;
  gap: 11px;
  text-align: left;
  flex: 1;
  min-width: 0;
  padding: 10px;
}
.entry:disabled {
  opacity: 1;
  cursor: default;
}
.symbol {
  display: grid;
  place-items: center;
  border-radius: 50%;
  width: 32px;
  height: 32px;
  flex: none;
  background: var(--soft);
  color: var(--muted);
}
.fresh .symbol {
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  color: color-mix(in srgb, var(--accent) 65%, var(--text));
}
.body {
  display: grid;
  gap: 2px;
  overflow-wrap: anywhere;
  font-size: 13px;
  color: var(--muted);
}
.body strong {
  color: var(--secondary);
  font-size: 14px;
  font-weight: 500;
}
.fresh strong {
  color: var(--text);
  font-weight: 600;
}
.body span:last-child,
.body time {
  font-size: 12px;
}
.mark {
  position: relative;
}
.mark::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--accent) 75%, var(--text));
}
.mark svg {
  display: none;
}
.mark:is(:hover, :focus-visible)::before {
  display: none;
}
.mark:is(:hover, :focus-visible) svg {
  display: block;
}
</style>
