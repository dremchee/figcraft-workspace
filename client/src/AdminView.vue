<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue'
import type { Catalog, DirectoryUser } from '@workspace/shared'
import { t, countLabel } from './i18n'
import { managePath } from './paths'
import { message, request } from './catalog'
import WorkspaceRow from './WorkspaceRow.vue'
import PersonDialog from './PersonDialog.vue'
import Icon from './Icon.vue'

const props = defineProps<{ data: Catalog }>()
const people = shallowRef<DirectoryUser[]>([])
const query = shallowRef('')
const users = shallowRef(false)
const target = shallowRef<DirectoryUser>()
const busy = shallowRef(false)
const error = shallowRef('')
const groups = computed(() =>
  props.data.teams.map(team => {
    const members = props.data.members.filter(p => p.teamId === team.id)
    const owner = members.find(p => p.owner)
    const label = t('role.owner')
    const detail = team.owner
      ? t('access.self', { name: label })
      : owner
        ? label + ' · ' + (owner.name === label ? owner.email : owner.name)
        : undefined
    return { ...team, count: members.length, ownerName: owner?.name, detail }
  }),
)
const matches = (value: string) => value.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())
const teams = computed(() => groups.value.filter(g => matches([g.name, g.ownerName, g.detail].join(' '))))
const accounts = computed(() => people.value.filter(p => matches(p.name + ' ' + p.email)))
async function load() {
  error.value = ''
  busy.value = true
  try {
    people.value = (await request<{ users: DirectoryUser[] }>({ action: 'directory' })).users
  } catch (e) {
    error.value = message(e)
  } finally {
    busy.value = false
  }
}
onMounted(() => {
  if (props.data.user.workspaceAdmin) load()
})
async function confirm() {
  const person = target.value
  if (!person || busy.value) return
  busy.value = true
  try {
    await request({ action: 'suspend', userId: person.id, suspended: !person.suspended })
    target.value = undefined
    await load()
  } catch (e) {
    error.value = message(e)
  } finally {
    busy.value = false
  }
}

function selectDirectory(showUsers: boolean) {
  if (users.value === showUsers) return
  users.value = showUsers
  query.value = ''
}

function setTarget(person?: DirectoryUser) {
  target.value = person
  error.value = ''
}
</script>
<template>
  <div class="admin">
    <div class="tools">
      <div class="segments">
        <button :aria-pressed="!users" @click="selectDirectory(false)">
          {{ t('nav.teams') }} <span>{{ groups.length }}</span>
        </button>
        <button :aria-pressed="users" @click="selectDirectory(true)">
          {{ t('admin.users') }} <span v-if="people.length || (!busy && !error)">{{ people.length }}</span>
        </button>
      </div>
      <label class="filter">
        <Icon name="search" />
        <input v-model="query" type="search" :placeholder="t('search.open')" :aria-label="t('search.open')" />
      </label>
    </div>
    <p v-if="error && !target" class="row pending" role="alert">
      {{ error }} <button class="btn secondary" @click="load">{{ t('common.retry') }}</button>
    </p>
    <p v-if="users && busy && !people.length" role="status" class="no-results">{{ t('common.loading') }}</p>
    <template v-if="users">
      <WorkspaceRow
        v-for="person in accounts"
        :key="person.id"
        class="person"
        :name="person.name"
        :detail="person.email"
      >
        <template #meta>
          <p v-if="person.workspaceAdmin" class="mobile-only">{{ t('admin.role') }}</p>
          <p v-if="person.suspended" class="danger">{{ t('admin.suspended') }}</p>
        </template>
        <p v-if="person.workspaceAdmin" class="desktop-only">{{ t('admin.role') }}</p>
        <button
          v-else
          class="btn secondary compact-action"
          :disabled="busy"
          @click="setTarget(person)"
          :title="t(person.suspended ? 'admin.restore' : 'admin.block')"
          :aria-label="t(person.suspended ? 'admin.restore' : 'admin.block')"
        >
          <Icon class="mobile-only" :name="person.suspended ? 'unlock' : 'lock'" />
          <span class="desktop-only">{{ t(person.suspended ? 'admin.restore' : 'admin.block') }}</span>
        </button>
      </WorkspaceRow>
    </template>
    <template v-else>
      <WorkspaceRow
        v-for="team in teams"
        :key="team.id"
        :to="managePath(team.id)"
        icon="team"
        :name="team.name"
        :detail="team.detail"
      >
        <p>{{ countLabel('member', team.count) }}</p>
      </WorkspaceRow>
    </template>
    <p v-if="!busy && !error && !(users ? accounts : teams).length" class="no-results">{{ t('admin.empty') }}</p>
    <PersonDialog
      v-if="target"
      :person="target"
      :title="t(target.suspended ? 'admin.restore' : 'admin.block')"
      :destructive="!target.suspended"
      :busy="busy"
      :error="error"
      @close="setTarget()"
      @confirm="confirm"
    >
      <p v-if="!target.suspended">{{ t('admin.warning') }}</p>
    </PersonDialog>
  </div>
</template>

<style scoped>
.tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.filter {
  position: relative;
  width: min(42%, 260px);
}
.filter svg {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  left: 12px;
  width: 17px;
  color: var(--muted);
  pointer-events: none;
}
.filter input[type='search'] {
  padding-left: 38px;
  min-height: 40px;
  background: var(--field);
  border-color: var(--line);
}
.segments button {
  flex: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 6px 14px;
}
.segments span {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  opacity: 0.8;
}
.no-results {
  text-align: center;
  margin: 40px 0;
}
@media (max-width: 620px) {
  .tools {
    flex-direction: column;
    align-items: stretch;
  }
  .filter {
    width: 100%;
  }
  .filter input[type='search'] {
    max-width: none;
    font-size: 16px;
  }
  .segments button {
    padding: 5px 6px;
  }
}
</style>
