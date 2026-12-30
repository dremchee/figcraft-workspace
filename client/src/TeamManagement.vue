<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/vue/menu'
import type { Catalog, Project, Team } from '@workspace/shared'
import { t, locale } from './i18n'
import { message, request } from './catalog'
import { membersPath } from './paths'
import Modal from './Modal.vue'
import ProjectAccess from './ProjectAccess.vue'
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
  <div class="row summary">
    <h2 class="mr-auto truncate">{{ team.name }}</h2>
    <button class="icon" :title="t('team.rename')" :aria-label="t('team.rename')" @click="emit('rename')">
      <Icon name="edit" />
    </button>
    <RouterLink v-if="data.user.workspaceAdmin" class="link" to="/admin">{{ t('admin.title') }}</RouterLink>
  </div>
  <div class="row projects">
    <strong class="mr-auto">{{ t('nav.projects') }}</strong>
    <button class="link" @click="emit('create')">{{ t('project.new') }}</button>
  </div>
  <div v-for="project in projects" :key="project.id" class="row project">
    <RouterLink class="row mr-auto min-w-0" :to="membersPath(project.id)">
      <Icon name="folder" /><span class="truncate">{{ project.name }}</span
      ><Icon name="next" />
    </RouterLink>
    <button class="btn" @click="inviting = project">{{ t('access.invite') }}</button>
  </div>
  <h3>{{ t('settings.members') }} · {{ people.length.toLocaleString(locale) }}</h3>
  <div v-for="member in people" :key="member.id" class="row person">
    <span class="avatar">{{ member.name[0] }}</span>
    <div class="mr-auto min-w-0">
      <strong>{{ member.id === data.user.id ? t('access.self', { name: member.name }) : member.name }}</strong>
      <p class="truncate">{{ member.email }}</p>
    </div>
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
  </div>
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
  padding: 14px 0;
  border-bottom: 1px solid var(--line);
}
.summary h2 {
  font-size: 20px;
}
.summary .link {
  max-width: 44%;
}
.projects {
  padding: 24px 0 8px;
  font-size: 16px;
}
.project {
  padding: 7px 0;
}
.project a {
  font-size: 15px;
  flex: 1;
  min-height: 38px;
}
.project a:hover,
.summary .icon:hover {
  color: var(--accent);
}
.person {
  min-height: 66px;
}
h3 {
  margin-top: 24px;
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
  .person .avatar {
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
