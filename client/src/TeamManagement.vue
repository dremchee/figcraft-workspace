<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/vue/menu'
import type { Catalog, Project, Team } from '@workspace/shared'
import { t, locale } from './i18n'
import { message, request } from './catalog'
import { membersPath } from './paths'
import PersonDialog from './PersonDialog.vue'
import WorkspaceRow from './WorkspaceRow.vue'
import Icon from './Icon.vue'

const props = defineProps<{ data: Catalog; team: Team; projects: Project[] }>()
const emit = defineEmits<{ refresh: [] }>()
type Member = Catalog['members'][number]
type Action = 'promote' | 'demote' | 'transfer' | 'remove'
const labels = {
  promote: 'team.promote',
  demote: 'team.demote',
  transfer: 'team.transfer',
  remove: 'access.remove',
} as const
const people = computed(() => props.data.members.filter(m => m.teamId === props.team.id))
const elevated = computed(() => props.data.user.workspaceAdmin || props.team.owner)
const pending = shallowRef<{ action: Action; member: Member }>()
const busy = shallowRef(false)
const error = shallowRef('')
async function save() {
  if (busy.value || !pending.value) return
  const { action, member } = pending.value
  busy.value = true
  error.value = ''
  try {
    const target = { teamId: props.team.id, userId: member.id }
    if (action === 'promote' || action === 'demote')
      await request({ ...target, action: 'admin', admin: action === 'promote' })
    else await request({ ...target, action })
    pending.value = undefined
    emit('refresh')
  } catch (e) {
    error.value = message(e)
  } finally {
    busy.value = false
  }
}

function cancelAction() {
  pending.value = undefined
  error.value = ''
}
</script>

<template>
  <h3>{{ t('team.projects') }}</h3>
  <p class="project-hint">{{ t(projects.length ? 'team.projectHint' : 'team.noProjects') }}</p>
  <WorkspaceRow
    v-for="project in projects"
    :key="project.id"
    :to="membersPath(project.id)"
    icon="folder"
    :name="project.name"
  />
  <h3>{{ t('settings.members') }} · {{ people.length.toLocaleString(locale) }}</h3>
  <WorkspaceRow
    v-for="member in people"
    :key="member.id"
    class="person member"
    :detail="member.email"
    :initial="member.name[0]"
    :name="member.id === data.user.id ? t('access.self', { name: member.name }) : member.name"
  >
    <p>{{ t(member.owner ? 'role.owner' : member.admin ? 'role.admin' : 'settings.teamMember') }}</p>
    <Menu v-if="!member.owner && member.id !== data.user.id && (elevated || !member.admin)" presentation="auto">
      <MenuTrigger class="icon more" :aria-label="t('access.roleFor', { email: member.email })"
        ><Icon name="more"
      /></MenuTrigger>
      <MenuContent class="popup" align="end" :side-offset="6">
        <MenuItem
          v-if="elevated"
          value="admin"
          @select="pending = { member, action: member.admin ? 'demote' : 'promote' }"
        >
          <Icon name="profile" />{{ t(member.admin ? 'team.demote' : 'team.promote') }}
        </MenuItem>
        <MenuItem v-if="elevated" value="transfer" @select="pending = { member, action: 'transfer' }"
          ><Icon name="team" />{{ t('team.transfer') }}</MenuItem
        >
        <MenuItem
          class="danger"
          value="remove"
          :title="t('access.removeMember', { name: member.name })"
          @select="pending = { member, action: 'remove' }"
          ><Icon name="logout" />{{ t('access.remove') }}</MenuItem
        >
      </MenuContent>
    </Menu>
  </WorkspaceRow>
  <PersonDialog
    v-if="pending"
    :person="pending.member"
    :title="t(pending.action === 'remove' ? 'access.confirm' : labels[pending.action])"
    :action="t(labels[pending.action])"
    :destructive="pending.action === 'remove'"
    :busy="busy"
    :error="error"
    @close="cancelAction"
    @confirm="save"
  >
    <p v-if="pending.action === 'remove'">{{ t('access.warning', { name: pending.member.name }) }}</p>
    <p v-else>
      {{
        t(
          pending.action === 'transfer'
            ? 'team.transferHint'
            : pending.action === 'promote'
              ? 'team.adminHint'
              : 'team.demoteHint',
        )
      }}
    </p>
  </PersonDialog>
</template>
<style scoped>
.project-hint {
  margin: 0 var(--page-inset) 12px;
}
</style>
