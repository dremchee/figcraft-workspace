<script setup lang="ts">
import WorkspaceRow from './WorkspaceRow.vue'
import WorkspaceSelect from './WorkspaceSelect.vue'
import { t, countLabel } from './i18n.ts'
import { computed, shallowRef } from 'vue'
import type { Catalog, Command, Project, ProjectRole } from '@workspace/shared'
import { managePath } from './paths'
import Icon from './Icon.vue'
import Modal from './Modal.vue'
import { date, labels, message, request } from './catalog'

const props = defineProps<{
  data: Catalog
  project: Project
  projects: Project[]
  inviting: boolean
  inviteOnly?: boolean
}>()
const emit = defineEmits<{ refresh: []; project: [id: string]; close: [] }>()
const removal = shallowRef<{ id: string; name: string }>()
const files = computed(() => props.data.documents.filter(d => d.projectId === props.project.id).length)
function close() {
  email.value = url.value = error.value = ''
  role.value = 'viewer'
  removal.value = undefined
  emit('close')
}
const email = shallowRef('')
const role = shallowRef<ProjectRole>('viewer')
const url = shallowRef('')
const copied = shallowRef(false)
const error = shallowRef('')
const busy = shallowRef(false)
const roles: ProjectRole[] = ['editor', 'commenter', 'viewer']
const projectItems = computed(() => props.projects.map(p => ({ value: p.id, label: p.name })))
const roleItems = computed(() => roles.map(value => ({ value, label: t(labels[value]) })))
const accessItems = computed(() => [{ value: 'none' as const, label: t('access.none') }, ...roleItems.value])
const invites = computed(() => props.data.invitations.filter(i => i.projectId === props.project.id))
const direct = computed(() => {
  const files = new Set(props.data.documents.filter(d => d.projectId === props.project.id).map(d => d.id))
  return new Set((props.data.fileGrants ?? []).filter(g => g.role && files.has(g.fileId)).map(g => g.userId))
})
const limitedItems = computed(() => [{ value: 'limited' as const, label: t('access.limited') }, ...accessItems.value])
const self = computed(() =>
  props.data.members.find(m => m.teamId === props.project.teamId && m.id === props.data.user.id),
)
const members = computed(() =>
  props.data.members
    .filter(m => m.teamId === props.project.teamId && m.id !== props.data.user.id)
    .map(m => ({
      ...m,
      direct: direct.value.has(m.id),
      role: props.data.grants.find(g => g.projectId === props.project.id && g.userId === m.id)?.role,
    })),
)
async function update(command: Command) {
  busy.value = true
  error.value = url.value = ''
  copied.value = false
  try {
    const result = await request<{ url?: string }>(command)
    url.value = result.url ?? ''
    if (url.value) email.value = ''
    if (command.action === 'remove') close()
    emit('refresh')
  } catch (e) {
    error.value = message(e)
  } finally {
    busy.value = false
  }
}
function setRole(userId: string, next: ProjectRole | 'none' | 'limited') {
  if (next === 'limited') return
  update({ action: 'role', userId, projectId: props.project.id, role: next === 'none' ? null : next })
}
async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    copied.value = true
  } catch {
    error.value = t('errors.copy')
  }
}
</script>
<template>
  <div v-if="!inviteOnly" class="row section-heading access-title">
    <div class="mr-auto min-w-0">
      <WorkspaceSelect
        v-if="projects.length > 1"
        variant="compact"
        class="mr-auto"
        :label="t('project.label')"
        :model-value="project.id"
        :items="projectItems"
        :disabled="busy"
        @update:model-value="emit('project', $event)"
      />
      <strong v-else class="mr-auto truncate">{{ project.name }}</strong>
      <p>
        {{ countLabel('design', files) }} ·
        {{
          countLabel('member', Number(!!self) + members.filter(m => m.owner || m.admin || m.role || m.direct).length)
        }}
      </p>
    </div>
    <RouterLink
      class="btn secondary"
      :to="managePath(project.teamId)"
      :aria-label="t('team.manage')"
      :title="t('team.manage')"
    >
      <Icon class="mobile-only" name="settings" /><span class="desktop-only">{{ t('team.manage') }}</span>
    </RouterLink>
  </div>
  <Modal v-if="inviting" :title="t('access.inviteTo', { project: project.name })" :busy="busy" @close="close">
    <form v-if="!url" @submit.prevent="update({ action: 'invite', projectId: project.id, email, role })">
      <label
        >{{ t('auth.email') }}
        <input
          v-model.trim="email"
          :aria-label="t('access.email')"
          type="email"
          :placeholder="t('access.emailHint')"
          required
          autofocus
        />
      </label>
      <WorkspaceSelect v-model="role" :label="t('access.projectRole')" :items="roleItems" :disabled="busy" />
      <p>{{ t('access.inviteHint') }}</p>
      <div class="row justify-end">
        <button type="button" class="btn secondary" :disabled="busy" @click="close">{{ t('common.cancel') }}</button>
        <button class="btn primary" :aria-label="t('access.create')" :disabled="busy">{{ t('access.invite') }}</button>
      </div>
    </form>
    <template v-else>
      <input
        :value="url"
        readonly
        :aria-label="t('access.link')"
        @focus="($event.target as HTMLInputElement).select()"
      />
      <button class="btn primary w-full" @click="copy">{{ copied ? t('common.copied') : t('common.copy') }}</button>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
  </Modal>
  <Modal v-else-if="removal" :title="t('access.confirm')" :busy="busy" @close="close">
    <p>{{ t('access.warning', { name: removal.name }) }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="row justify-end">
      <button class="btn secondary" :disabled="busy" @click="close">{{ t('common.cancel') }}</button>
      <button
        class="btn destructive"
        :disabled="busy"
        @click="update({ action: 'remove', userId: removal.id, teamId: project.teamId })"
      >
        {{ t('access.remove') }}
      </button>
    </div>
  </Modal>
  <p v-else-if="error" role="alert">{{ error }}</p>
  <template v-if="!inviteOnly">
    <WorkspaceRow
      v-if="self"
      class="person"
      :initial="data.user.name[0]"
      :name="t('access.self', { name: data.user.name })"
      :detail="data.user.email"
    >
      <p>{{ t(project.role === 'admin' ? 'role.admin' : 'role.owner') }}</p>
    </WorkspaceRow>

    <WorkspaceRow v-for="member in members" :key="member.id" class="person" :name="member.name" :detail="member.email">
      <p v-if="member.owner || member.admin">{{ t(member.owner ? 'role.owner' : 'role.admin') }}</p>
      <WorkspaceSelect
        v-else
        variant="compact"
        :model-value="member.role ?? (member.direct ? 'limited' : 'none')"
        :items="member.direct && !member.role ? limitedItems : accessItems"
        :label="t('access.roleFor', { email: member.email })"
        :disabled="busy"
        @update:model-value="setRole(member.id, $event)"
      />
      <button
        v-if="!member.owner && !member.admin"
        class="icon remove-member"
        :aria-label="t('access.removeMember', { name: member.name })"
        :title="t('access.removeMember', { name: member.name })"
        :disabled="busy"
        @click="removal = member"
      >
        <Icon name="close" />
      </button>
    </WorkspaceRow>
    <h3 v-if="invites.length">{{ t('access.invites') }}</h3>
    <WorkspaceRow
      v-for="i in invites"
      :key="i.id"
      class="person"
      icon="mail"
      :name="i.email"
      :detail="t(labels[i.role]) + ' · ' + t('access.expires', { date: date.format(new Date(i.expiresAt)) })"
    >
      <button class="link" :disabled="busy" @click="update({ action: 'cancel', id: i.id })">
        {{ t('common.revoke') }}
      </button>
    </WorkspaceRow>
  </template>
</template>
