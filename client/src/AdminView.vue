<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue'
import type { Catalog, DirectoryUser } from '@workspace/shared'
import { t, countLabel } from './i18n'
import { managePath } from './paths'
import { message, request } from './catalog'
import Modal from './Modal.vue'
import Icon from './Icon.vue'

const props = defineProps<{ data: Catalog }>()
defineEmits<{ refresh: []; logout: []; desktop: [] }>()
const people = shallowRef<DirectoryUser[]>([])
const query = shallowRef('')
const users = shallowRef(false)
const target = shallowRef<DirectoryUser>()
const busy = shallowRef(false)
const error = shallowRef('')
const groups = computed(() =>
  props.data.teams.map(team => {
    const members = props.data.members.filter(p => p.teamId === team.id)
    return { ...team, count: members.length, ownerName: members.find(p => p.owner)?.name }
  }),
)
const matches = (value: string) => value.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())
const teams = computed(() => groups.value.filter(g => matches(g.name + ' ' + g.ownerName)))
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
  users.value = showUsers
  query.value = ''
}

function setTarget(person?: DirectoryUser) {
  target.value = person
  error.value = ''
}
</script>
<template>
  <main v-if="!data.user.workspaceAdmin" class="login">
    <div class="panel">
      <h2>{{ t('errors.missing') }}</h2>
      <RouterLink class="btn" to="/">{{ t('nav.home') }}</RouterLink>
    </div>
  </main>
  <main v-else class="admin">
    <header class="row">
      <RouterLink class="row" to="/"><Icon name="back" /> Workspace</RouterLink>
      <span class="slash">/</span>
      <h1>{{ t('admin.title') }}</h1>
    </header>
    <div class="tools">
      <div class="segments">
        <button :aria-pressed="!users" @click="selectDirectory(false)">
          {{ t('nav.teams') }} · {{ groups.length }}
        </button>
        <button :aria-pressed="users" @click="selectDirectory(true)">
          {{ t('admin.users') }} · {{ people.length }}
        </button>
      </div>
      <input v-model="query" type="search" :placeholder="t('search.open')" :aria-label="t('search.open')" />
    </div>
    <p v-if="error && !target" role="alert">
      {{ error }} <button class="link" @click="load">{{ t('common.retry') }}</button>
    </p>
    <template v-if="users">
      <div v-for="person in accounts" :key="person.id" class="person row">
        <span class="avatar">{{ person.name[0] }}</span>
        <div class="mr-auto min-w-0">
          <strong>{{ person.name }}</strong>
          <p class="truncate" :title="person.email">{{ person.email }}</p>
        </div>
        <p v-if="person.workspaceAdmin">{{ t('admin.role') }}</p>
        <button v-else class="btn" :disabled="busy" @click="setTarget(person)">
          {{ t(person.suspended ? 'admin.restore' : 'admin.block') }}
        </button>
      </div>
    </template>
    <template v-else>
      <RouterLink v-for="team in teams" :key="team.id" class="person row" :to="managePath(team.id)">
        <span class="avatar"><Icon name="team" /></span>
        <div class="mr-auto min-w-0">
          <strong>{{ team.name }}</strong>
          <p>{{ t('role.owner') }} · {{ team.ownerName }}</p>
        </div>
        <p>{{ countLabel('member', team.count) }}</p>
        <Icon name="next" />
      </RouterLink>
    </template>
    <p v-if="!busy && !error && !(users ? accounts : teams).length" class="no-results">{{ t('admin.empty') }}</p>
    <Modal
      v-if="target"
      :title="t(target.suspended ? 'admin.restore' : 'admin.block')"
      :busy="busy"
      @close="setTarget()"
    >
      <strong>{{ target.name }} · {{ target.email }}</strong>
      <p v-if="!target.suspended">{{ t('admin.warning') }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="row justify-end">
        <button class="btn secondary" :disabled="busy" @click="setTarget()">{{ t('common.cancel') }}</button>
        <button class="btn" :class="target.suspended ? 'primary' : 'destructive'" :disabled="busy" @click="confirm">
          {{ t(target.suspended ? 'admin.restore' : 'admin.block') }}
        </button>
      </div>
    </Modal>
  </main>
</template>
<style scoped>
.admin {
  width: min(820px, 92vw);
  margin: auto;
  padding-bottom: 60px;
  overflow-wrap: anywhere;
}
header {
  padding: 36px 0;
  font-size: 17px;
}
header a,
.slash {
  color: var(--muted);
}
h1 {
  font-size: 19px;
  line-height: 1.3;
  letter-spacing: -0.02em;
}
.tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.tools input {
  width: min(100%, 260px);
  min-width: 0;
}
.segments {
  width: auto;
  flex: none;
  max-width: 100%;
}
.segments button {
  flex: 1 1 auto;
  padding: 6px 12px;
  line-height: 20px;
  white-space: nowrap;
}
.person {
  padding: 10px 12px;
  min-height: 68px;
}
.person:hover {
  background: var(--soft);
}
.no-results {
  text-align: center;
  margin: 40px 0;
}
@media (max-width: 620px) {
  header {
    gap: 8px;
    padding: 24px 0;
    font-size: 14px;
  }
  h1 {
    font-size: 16px;
  }
  .tools {
    flex-direction: column;
    align-items: stretch;
  }
  .tools input {
    width: 100%;
    max-width: none;
  }
  .segments {
    width: 100%;
  }
  .segments button {
    padding: 5px 6px;
    white-space: normal;
    overflow-wrap: normal;
  }
  .person {
    padding-inline: 0;
  }
  .person > p {
    max-width: 32%;
  }
}
</style>
