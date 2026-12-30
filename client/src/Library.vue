<script setup lang="ts">
import { t, locale, countLabel } from './i18n.ts'
import { computed, onMounted, onUnmounted, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { managePath, membersPath, projectPath, teamPath } from './paths'
import WorkspaceHeader from './WorkspaceHeader.vue'
import { isManager, managesTeam, type Catalog, type Design, type Editor } from '@workspace/shared'
import { sorts, type Page, message, request, timeOf } from './catalog'
import { cardHref, destination, layout } from './preferences'
import Icon from './Icon.vue'
import CatalogCard from './CatalogCard.vue'
import AdminView from './AdminView.vue'
import WorkspaceRow from './WorkspaceRow.vue'
import TeamManagement from './TeamManagement.vue'
import ProjectAccess from './ProjectAccess.vue'
import DesignDialog from './DesignDialog.vue'
import OpenDialog from './OpenDialog.vue'
import SearchDialog from './SearchDialog.vue'
import ShareDialog from './ShareDialog.vue'
import Settings from './Settings.vue'

const props = defineProps<{ data: Catalog }>()
const emit = defineEmits<{ refresh: []; logout: []; desktop: [doc: Design] }>()
const router = useRouter()
const route = useRoute()
// The route view is keyed by URL. Account pages keep a per-history-entry
// return destination, validated against the current catalog after a reload.
const { name, params } = route
const page: Page =
  name === 'admin' || name === 'manage' || name === 'settings' || name === 'profile' || name === 'access'
    ? name
    : 'catalog'
const context = page === 'settings' || page === 'profile' ? history.state?.catalog : undefined
const project = computed(() => props.data.projects.find(p => p.id === (params.projectId ?? context?.projectId)))
const team = computed(() =>
  page === 'admin'
    ? undefined
    : (props.data.teams.find(t => t.id === (project.value?.teamId ?? params.teamId ?? context?.teamId)) ??
      (params.teamId ? undefined : props.data.teams[0])),
)
const invalid = computed(
  () =>
    name === 'missing' ||
    (page === 'admin' && !props.data.user.workspaceAdmin) ||
    (params.teamId && !team.value) ||
    (params.projectId && !project.value) ||
    ((page === 'access' || page === 'manage') && !managesTeam(team.value)),
)
const projects = computed(() => props.data.projects.filter(p => p.teamId === team.value?.id))
const byId = computed(() => new Map(projects.value.map(p => [p.id, p])))
const managed = computed(() => project.value ?? projects.value[0])
const writable = computed(() => projects.value.some(p => p.role === 'editor' || isManager(p.role)))
const section =
  name === 'projects' || name === 'default-projects' || context?.section === 'projects'
    ? 'projects'
    : name === 'all' || name === 'default-all' || context?.section === 'all'
      ? 'all'
      : 'recent'
const sort = shallowRef<keyof typeof sorts>('time')
const inviting = shallowRef(false)
type Dialog = 'renameTeam' | 'team' | 'project' | 'create' | 'import' | 'rename' | 'move' | 'share' | 'search' | 'open'
const mode = shallowRef<Dialog>()
const selected = shallowRef<Design>()
const notice = shallowRef('')
const error = shallowRef('')
const list = computed(() => layout.value === 'list')
const documents = computed(() =>
  props.data.documents.filter(d => byId.value.has(d.projectId)).sort((a, b) => timeOf(b).localeCompare(timeOf(a))),
)
const docs = computed(() => {
  const items = project.value
    ? documents.value.filter(d => d.projectId === project.value?.id)
    : documents.value.slice(0, section === 'recent' ? 18 : undefined)
  if (sort.value === 'name') items.sort((a, b) => a.name.localeCompare(b.name, locale.value, { numeric: true }))
  if (sort.value === 'added') items.sort((a, b) => b.importedAt.localeCompare(a.importedAt))
  return items
})
function count(id: string) {
  const n = documents.value.filter(d => d.projectId === id).length
  return countLabel('design', n)
}
function navigate(next: Page) {
  if (next === 'manage') {
    if (team.value) router.push(managePath(team.value.id))
  } else if (next === 'access') {
    if (managed.value) router.push(membersPath(managed.value.id))
  } else if (next === 'catalog') {
    router.push(project.value ? projectPath(project.value.id) : teamPath(team.value?.id, section))
  } else {
    const catalog = { teamId: team.value?.id ?? null, projectId: project.value?.id ?? null, section }
    router.push({ name: next, state: { catalog } })
  }
}
function show(next: Dialog, doc?: Design) {
  selected.value = doc
  mode.value = next
}
function openDesign(doc: Design, target: Editor | 'ask' = destination.value) {
  if (target === 'ask') return show('open', doc)
  mode.value = undefined
  if (target === 'desktop') emit('desktop', doc)
  else router.push(cardHref(doc, byId.value.get(doc.projectId), target))
}
async function disconnect(fileId: string) {
  error.value = notice.value = ''
  try {
    await request({ action: 'disconnect', fileId })
    notice.value = t('session.requested')
    emit('refresh')
  } catch (e) {
    error.value = message(e)
  }
}
function shortcut(e: KeyboardEvent) {
  if (
    (e.metaKey || e.ctrlKey) &&
    e.key.toLowerCase() === 'k' &&
    !mode.value &&
    !inviting.value &&
    !document.querySelector('[role=dialog]') &&
    team.value
  ) {
    e.preventDefault()
    show('search')
  }
}
// A restored tab skips mounting, so recheck permissions and thumbnail revisions here.
function restore(event: PageTransitionEvent) {
  if (event.persisted) emit('refresh')
}
onMounted(() => {
  window.addEventListener('keydown', shortcut)
  window.addEventListener('pageshow', restore)
})
onUnmounted(() => {
  window.removeEventListener('keydown', shortcut)
  window.removeEventListener('pageshow', restore)
})
</script>
<template>
  <main v-if="invalid" class="login">
    <div class="panel">
      <h2>{{ t('errors.missing') }}</h2>
      <RouterLink class="btn" to="/">{{ t('nav.home') }}</RouterLink>
    </div>
  </main>
  <div v-else class="shell">
    <WorkspaceHeader
      :data="data"
      :team="team"
      :project="project"
      :projects="projects"
      :section="section"
      :page="page"
      :sort="sort"
      :has-docs="!!docs.length"
      :writable="writable"
      @navigate="navigate"
      @refresh="emit('refresh')"
      @sort="sort = $event"
      @invite="inviting = true"
      @show="show"
      @logout="emit('logout')"
    />
    <div v-if="team?.pending" class="pending">
      {{ t('session.pending', { n: team.pending.toLocaleString(locale) }) }}
      <button class="link" @click="emit('refresh')">{{ t('common.refresh') }}</button>
    </div>
    <main v-if="page !== 'catalog'" class="access-panel">
      <AdminView v-if="page === 'admin'" :data="data" />
      <TeamManagement
        v-else-if="page === 'manage' && team"
        :team="team"
        :data="data"
        :projects="projects"
        @rename="show('renameTeam')"
        @create="show('project')"
        @refresh="emit('refresh')"
      />
      <ProjectAccess
        v-else-if="page === 'access' && managesTeam(team) && managed"
        :key="managed.id"
        :data="data"
        :projects="projects"
        :project="managed"
        :inviting="inviting"
        @close="inviting = false"
        @project="router.push(membersPath($event))"
        @refresh="emit('refresh')"
      />
      <Settings
        v-else
        :data="data"
        :team="team"
        :has-projects="!!managed"
        :profile="page === 'profile'"
        @profile="navigate('profile')"
        @access="navigate('manage')"
        @logout="emit('logout')"
      />
    </main>
    <main v-else-if="!projects.length" class="empty">
      <h2>{{ team ? t('catalog.noProjects') : t('catalog.noTeams') }}</h2>
      <button v-if="managesTeam(team)" class="btn primary" @click="show('project')">{{ t('project.create') }}</button>
      <button v-else-if="!team" class="btn primary" @click="show('team')">{{ t('team.create') }}</button>
      <p v-else>{{ t('catalog.requestAccess') }}</p>
    </main>
    <main v-else>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else-if="notice" role="status">{{ notice }}</p>
      <div v-if="section === 'projects'" class="access-panel">
        <WorkspaceRow
          v-for="p in projects"
          :key="p.id"
          :to="projectPath(p.id)"
          class="project-row"
          icon="folder"
          :name="p.name"
          ><p>{{ count(p.id) }}</p></WorkspaceRow
        >
      </div>
      <template v-else>
        <div v-if="!docs.length" class="empty">
          <Icon name="folder" />
          <h2>{{ t('catalog.empty') }}</h2>
          <template v-if="writable">
            <p>{{ t('catalog.hint') }}</p>
            <button class="btn primary" @click="show('create')">{{ t('design.create') }}</button>
            <button class="link" @click="show('import')">{{ t('import.file') }}</button>
          </template>
        </div>
        <div class="cards" :class="{ list }">
          <div v-if="list && docs.length" class="table-head">
            <span>{{ t('common.name') }}</span><span>{{ t('project.label') }}</span
            ><span>{{ t('catalog.lastOpened') }}</span
            ><span>{{ t('common.size') }}</span>
          </div>
          <CatalogCard
            v-for="doc in docs"
            :key="doc.id"
            :doc="doc"
            :folder="byId.get(doc.projectId)!"
            :list="list"
            :movable="projects.length > 1"
            @open="openDesign(doc)"
            @desktop="emit('desktop', doc)"
            @dialog="show($event, doc)"
            @disconnect="disconnect(doc.id)"
          />
        </div>
      </template>
    </main>
  </div>
  <SearchDialog
    v-if="mode === 'search'"
    :projects="projects"
    :documents="documents"
    @open="openDesign($event)"
    @close="mode = undefined"
  />
  <OpenDialog
    v-else-if="mode === 'open' && selected"
    :doc="selected"
    :project="byId.get(selected.projectId)!"
    @choose="openDesign(selected, $event)"
    @close="mode = undefined"
  />
  <ShareDialog
    v-else-if="mode === 'share' && selected"
    :doc="selected"
    :can-share="managesTeam(team)"
    :data="data"
    @refresh="emit('refresh')"
    @close="mode = undefined"
  />
  <DesignDialog
    v-else-if="mode && mode !== 'share' && mode !== 'open'"
    :mode="mode"
    :team-id="team?.id"
    :team-name="team?.name"
    :project-id="project?.id"
    :projects="projects"
    :doc="selected"
    @refresh="emit('refresh')"
    @close="mode = undefined"
  />
</template>
