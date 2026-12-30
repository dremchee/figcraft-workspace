<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/vue/menu'
import type { Catalog, Project, Team } from '@workspace/shared'
import { t, locale } from './i18n'
import { message, request } from './catalog'
import { membersPath } from './paths'
import Modal from './Modal.vue'
import ProjectAccess from './ProjectAccess.vue'
import WorkspaceRow from './WorkspaceRow.vue'
import Icon from './Icon.vue'

const props = defineProps<{ data: Catalog; team: Team; projects: Project[] }>()
const emit = defineEmits<{ rename: []; create: []; refresh: [] }>()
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
const inviting = shallowRef<Project>()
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
  <div class="row summary section-heading">
    <h2 class="truncate">{{ team.name }}</h2>
    <button class="icon" :title="t('team.rename')" :aria-label="t('team.rename')" @click="emit('rename')">
      <Icon name="edit" />
    </button>
    <RouterLink
      v-if="data.user.workspaceAdmin"
      class="btn secondary ml-auto compact-action"
      to="/admin"
      :aria-label="t('admin.title')"
      :title="t('admin.title')"
    >
      <Icon class="mobile-only" name="team" /><span class="desktop-only">{{ t('admin.title') }}</span>
    </RouterLink>
  </div>
  <div class="row projects section-heading">
    <strong class="mr-auto">{{ t('nav.projects') }}</strong>
    <button class="btn secondary" @click="emit('create')">{{ t('project.new') }}</button>
  </div>
  <div v-for="project in projects" :key="project.id" class="row workspace-row team-project">
    <RouterLink class="row mr-auto min-w-0" :to="membersPath(project.id)">
      <span class="row-icon"><Icon name="folder" /></span><strong class="truncate">{{ project.name }}</strong
      ><Icon class="row-next" name="next" />
    </RouterLink>
    <button
      class="btn secondary compact-action"
      :aria-label="t('access.invite')"
      :title="t('access.invite')"
      @click="inviting = project"
    >
      <Icon class="mobile-only" name="members" /><span class="desktop-only">{{ t('access.invite') }}</span>
    </button>
  </div>
  <h3>{{ t('settings.members') }} · {{ people.length.toLocaleString(locale) }}</h3>
  <WorkspaceRow
    v-for="member in people"
    :key="member.id"
    class="person"
    :detail="member.email"
    :initial="member.name[0]"
    :name="member.id === data.user.id ? t('access.self', { name: member.name }) : member.name"
  >
    <p class="position">{{ t(member.owner ? 'role.owner' : member.admin ? 'role.admin' : 'settings.teamMember') }}</p>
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
        <MenuItem class="danger" value="remove" @select="pending = { member, action: 'remove' }"
          ><Icon name="logout" />{{ t('access.remove') }}</MenuItem
        >
      </MenuContent>
    </Menu>
  </WorkspaceRow>
  <ProjectAccess
    v-if="inviting"
    :project="inviting"
    :data="data"
    :projects="projects"
    inviting
    invite-only
    @close="inviting = undefined"
    @refresh="emit('refresh')"
  />
  <Modal v-if="pending" :title="t(labels[pending.action])" :busy="busy" @close="cancelAction">
    <strong>{{ pending.member.name }} · {{ pending.member.email }}</strong>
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
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="row justify-end">
      <button class="btn secondary" :disabled="busy" @click="cancelAction">{{ t('common.cancel') }}</button>
      <button
        class="btn"
        :class="pending.action === 'remove' ? 'destructive' : 'primary'"
        :disabled="busy"
        @click="save"
      >
        {{ t(labels[pending.action]) }}
      </button>
    </div>
  </Modal>
</template>
<style scoped>
.summary {
  gap: 6px;
  border-bottom: 1px solid var(--line);
  padding-bottom: 16px;
}
.summary h2 {
  font-size: 18px;
}
.summary .btn {
  max-width: 48%;
  white-space: normal;
}
.projects {
  margin-top: 16px;
}
.team-project a {
  flex: 1;
  min-height: 40px;
}
.team-project strong {
  font-weight: 550;
  letter-spacing: -0.01em;
}
.team-project button {
  flex: none;
}
.position {
  max-width: 35%;
  text-align: right;
}
@media (max-width: 520px) {
  .person {
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr) 32px;
    gap: 0 10px;
  }
  .person :deep(.avatar) {
    grid-area: 1/1/3/2;
  }
  .person .more {
    grid-area: 1/3/3/4;
    width: 32px;
  }
  .position {
    grid-column: 2;
    max-width: none;
    text-align: left;
  }
}
</style>
