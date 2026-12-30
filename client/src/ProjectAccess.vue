<script setup lang="ts">
import ModalActions from './ModalActions.vue'
import WorkspaceRow from './WorkspaceRow.vue'
import WorkspaceSelect from './WorkspaceSelect.vue'
import { t, countLabel } from './i18n.ts'
import { computed, shallowRef } from 'vue'
import type { Catalog, Command, Project, ProjectRole } from '@workspace/shared'
import Icon from './Icon.vue'
import Modal from './Modal.vue'
import { date, labels, message, request } from './catalog'

const props = defineProps<{
  data: Catalog
  project: Project
  projects: Project[]
}>()
const emit = defineEmits<{ refresh: []; project: [id: string] }>()
const inviting = shallowRef(false)
const files = computed(() => props.data.documents.filter(d => d.projectId === props.project.id).length)
function close() {
  email.value = url.value = error.value = ''
  role.value = 'viewer'
  inviting.value = false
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
const groups = computed(() => {
  const grants = new Map(props.data.grants.filter(g => g.projectId === props.project.id).map(g => [g.userId, g.role]))
  const people = props.data.members
    .filter(m => m.teamId === props.project.teamId && m.id !== props.data.user.id)
    .map(m => ({
      ...m,
      role: grants.get(m.id) ?? (direct.value.has(m.id) ? ('limited' as const) : ('none' as const)),
    }))
  const hasAccess = (person: (typeof people)[number]) => person.owner || person.admin || person.role !== 'none'
  return { active: people.filter(hasAccess), inactive: people.filter(m => !hasAccess(m)) }
})
async function update(command: Extract<Command, { action: 'role' | 'invite' | 'cancel' }>) {
  busy.value = true
  error.value = url.value = ''
  copied.value = false
  try {
    const result = await request<{ url?: string }>(command)
    url.value = result.url ?? ''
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
  <div class="access-title row">
    <div class="min-w-0 flex-1">
      <WorkspaceSelect
        v-if="projects.length > 1"
        variant="compact"
        :label="t('project.label')"
        :model-value="project.id"
        :items="projectItems"
        :disabled="busy"
        @update:model-value="emit('project', $event)"
      />
      <strong v-else class="block truncate">{{ project.name }}</strong>
      <p>
        {{ countLabel('design', files) }} ·
        {{ countLabel('member', Number(!!self) + groups.active.length) }}
      </p>
    </div>
    <button class="btn secondary invite" :disabled="busy" @click="inviting = true">
      <Icon name="members" />{{ t('access.invite') }}
    </button>
  </div>
  <Modal v-if="inviting" :title="t('access.inviteTo', { project: project.name })" :busy="busy" @close="close">
    <form v-if="!url" @submit.prevent="update({ action: 'invite', projectId: project.id, email, role })">
      <label
        >{{ t('auth.email') }}
        <input
          v-model.trim="email"
          :disabled="busy"
          :aria-label="t('access.email')"
          type="email"
          :placeholder="t('access.emailHint')"
          required
          autofocus
        />
      </label>
      <WorkspaceSelect v-model="role" :label="t('access.projectRole')" :items="roleItems" :disabled="busy" />
      <p>{{ t('access.manualInvite') }}</p>
      <ModalActions :busy="busy" @cancel="close">
        <button type="submit" class="btn primary" :disabled="busy">
          {{ t('access.create') }}
        </button>
      </ModalActions>
    </form>
    <template v-else>
      <WorkspaceRow class="identity" icon="mail" :name="email" :detail="t(labels[role])" />
      <p>{{ t('access.inviteHint') }}</p>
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
  <p v-else-if="error" role="alert">{{ error }}</p>
  <WorkspaceRow
    v-if="self"
    class="person member"
    :initial="data.user.name[0]"
    :name="t('access.self', { name: data.user.name })"
    :detail="data.user.email"
  >
    <p>{{ t(project.role === 'admin' ? 'role.admin' : 'role.owner') }}</p>
  </WorkspaceRow>

  <template v-for="(members, group) in groups" :key="group">
    <h3 v-if="group === 'inactive' && members.length">{{ t('access.withoutAccess') }}</h3>
    <WorkspaceRow
      v-for="member in members"
      :key="member.id"
      class="person member"
      :name="member.name"
      :detail="member.email"
    >
      <p v-if="member.owner || member.admin">{{ t(member.owner ? 'role.owner' : 'role.admin') }}</p>
      <WorkspaceSelect
        v-else
        variant="compact"
        :model-value="member.role"
        :items="member.role === 'limited' ? limitedItems : accessItems"
        :label="t('access.roleFor', { email: member.email })"
        :disabled="busy"
        @update:model-value="setRole(member.id, $event)"
      />
    </WorkspaceRow>
  </template>
  <h3 v-if="invites.length">{{ t('access.invites') }}</h3>
  <WorkspaceRow
    v-for="i in invites"
    :key="i.id"
    class="person invitation"
    icon="mail"
    :name="i.email"
    :detail="t(labels[i.role]) + ' · ' + t('access.expires', { date: date.format(new Date(i.expiresAt)) })"
  >
    <button class="btn secondary" :disabled="busy" @click="update({ action: 'cancel', id: i.id })">
      {{ t('common.revoke') }}
    </button>
  </WorkspaceRow>
</template>
