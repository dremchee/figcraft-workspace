<script setup lang="ts">
import { t } from './i18n.ts'
import { useRouter } from 'vue-router'
import { projectPath, teamPath } from './paths'
import { computed } from 'vue'
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@ui-sdk/vue/menu'
import { managesTeam, type Catalog, type Project, type Team } from '@workspace/shared'
import { colors, sections, sorts, type Page } from './catalog'
import { layout } from './preferences'
import NotificationCenter from './NotificationCenter.vue'
import Icon from './Icon.vue'

const props = defineProps<{
  data: Catalog
  team?: Team
  project?: Project
  projects: Project[]
  writable: boolean
  section: keyof typeof sections
  page: Page
  sort: keyof typeof sorts
  hasDocs: boolean
}>()
const emit = defineEmits<{
  show: [mode: 'team' | 'renameTeam' | 'project' | 'create' | 'import' | 'search']
  navigate: [page: Page]
  logout: []
  invite: []
  refresh: []
  sort: [key: keyof typeof sorts]
}>()
const titles = {
  admin: 'admin.title',
  manage: 'team.manage',
  access: 'access.title',
  settings: 'settings.title',
  profile: 'settings.profile',
} as const
const title = computed(() =>
  props.page === 'catalog' ? (props.project?.name ?? t(sections[props.section])) : t(titles[props.page]),
)
const router = useRouter()
const list = computed(() => layout.value === 'list')

function navigate(page: Page) {
  emit('navigate', page)
}
function show(mode: 'team' | 'renameTeam' | 'project' | 'create' | 'import' | 'search') {
  emit('show', mode)
}
</script>
<template>
  <header class="top">
    <Menu presentation="auto">
      <MenuTrigger class="row min-w-0 team"
        ><span class="truncate">{{ page === 'admin' ? 'Workspace' : team?.name || t('nav.teams') }}</span
        ><Icon name="down"
      /></MenuTrigger>
      <MenuContent class="popup" align="start" :side-offset="10">
        <MenuItem v-for="t in data.teams" :key="t.id" :value="t.id" @select="router.push(teamPath(t.id))">
          <span class="mr-auto truncate">{{ t.name }}</span><Icon v-if="team?.id === t.id" name="check" />
        </MenuItem>
        <MenuSeparator />
        <MenuItem v-if="managesTeam(team)" value="manage" @select="navigate('manage')"
          ><Icon name="settings" />{{ t('team.manage') }}</MenuItem
        >
        <MenuItem v-if="managesTeam(team)" value="renameTeam" @select="show('renameTeam')"
          ><Icon name="edit" />{{ t('team.rename') }}</MenuItem
        >
        <MenuItem value="team" @select="show('team')"><Icon name="add" />{{ t('team.new') }}</MenuItem>
      </MenuContent>
    </Menu>
    <span class="slash">/</span>
    <h1 class="mr-auto min-w-0">
      <Menu presentation="auto">
        <MenuTrigger class="row section max-w-full" :aria-label="t('nav.sections')" :title="title">
          <span class="truncate" :class="{ 'desktop-only': page === 'access' || page === 'manage' }">{{ title }}</span>
          <span v-if="page === 'access' || page === 'manage'" class="mobile-only">{{
            t(page === 'access' ? 'access.short' : 'access.members')
          }}</span>
          <Icon name="down" />
        </MenuTrigger>
        <MenuContent class="popup" align="start" :side-offset="10">
          <MenuItem v-if="page !== 'catalog'" value="back" @select="navigate('catalog')"
            ><Icon name="back" />{{ t('nav.back') }}</MenuItem
          >
          <MenuItem
            v-for="(label, key) in sections"
            :key="key"
            :value="key"
            @select="router.push(teamPath(team?.id, key))"
          >
            <Icon :name="key === 'recent' ? 'clock' : key === 'all' ? 'layers' : 'folder'" />
            <span class="mr-auto">{{ t(label) }}</span><Icon
              v-if="page === 'catalog' && !project && key === section"
              name="check"
            />
          </MenuItem>
          <MenuSeparator />
          <MenuItem v-for="p in projects" :key="p.id" :value="p.id" @select="router.push(projectPath(p.id))">
            <Icon name="folder" :style="{ color: colors[p.color] }" /><span class="truncate mr-auto">{{ p.name }}</span>
            <Icon v-if="page === 'catalog' && project?.id === p.id" name="check" />
          </MenuItem>
          <MenuItem v-if="managesTeam(team)" value="add" @select="show('project')"
            ><Icon name="add" />{{ t('project.new') }}</MenuItem
          >
          <MenuSeparator class="mobile-only" />
          <MenuItem
            v-for="t in data.teams"
            :key="t.id"
            class="mobile-only"
            :value="'team-' + t.id"
            @select="router.push(teamPath(t.id))"
          >
            <span class="mr-auto truncate">{{ t.name }}</span><Icon v-if="team?.id === t.id" name="check" />
          </MenuItem>
          <MenuItem v-if="managesTeam(team)" class="mobile-only" value="manage" @select="navigate('manage')"
            ><Icon name="settings" />{{ t('team.manage') }}</MenuItem
          >
          <MenuItem v-if="managesTeam(team)" class="mobile-only" value="renameTeam" @select="show('renameTeam')"
            ><Icon name="edit" />{{ t('team.rename') }}</MenuItem
          >
          <MenuItem class="mobile-only" value="team" @select="show('team')"
            ><Icon name="add" />{{ t('team.new') }}</MenuItem
          >
        </MenuContent>
      </Menu>
    </h1>
    <template v-if="team">
      <template v-if="page === 'catalog'">
        <button
          v-if="project && managesTeam(team)"
          class="icon"
          :title="t('access.members')"
          :aria-label="t('access.members')"
          @click="navigate('access')"
        >
          <Icon name="members" />
        </button>
        <button
          v-if="section === 'projects' && managesTeam(team)"
          class="icon"
          :aria-label="t('project.new')"
          @click="show('project')"
        >
          <Icon name="newFolder" />
        </button>
        <template v-if="section !== 'projects' && hasDocs">
          <Menu presentation="auto" v-if="!project">
            <MenuTrigger class="icon" :aria-label="t('catalog.sort')"><Icon name="sort" /></MenuTrigger>
            <MenuContent class="popup" align="end">
              <MenuItem v-for="(label, key) in sorts" :key="key" :value="key" @select="$emit('sort', key)">
                <span class="mr-auto">{{ t(label) }}</span><Icon v-if="sort === key" name="check" />
              </MenuItem>
            </MenuContent>
          </Menu>
          <button
            class="icon"
            :aria-label="list ? t('catalog.grid') : t('catalog.list')"
            @click="layout = list ? 'grid' : 'list'"
          >
            <Icon :name="list ? 'grid' : 'list'" />
          </button>
        </template>
      </template>
      <button
        v-else-if="page === 'access'"
        class="row invite"
        :aria-label="t('access.invite')"
        @click="$emit('invite')"
      >
        <Icon name="members" /><span>{{ t('access.invite') }}</span>
      </button>
      <button class="icon search" :aria-label="t('search.open')" :title="t('search.shortcut')" @click="show('search')">
        <Icon name="search" />
      </button>
      <button v-if="writable" class="import row" :aria-label="t('import.open')" @click="show('import')">
        <Icon name="upload" /><span>{{ t('import.open') }}</span>
      </button>
      <Menu presentation="auto" v-if="writable || managesTeam(team)">
        <MenuTrigger class="btn primary new" :aria-label="t('common.create')"
          ><Icon name="add" /><span>{{ t('common.create') }}</span></MenuTrigger
        >
        <MenuContent class="popup" align="end" :side-offset="10">
          <MenuItem v-if="writable" value="new" @select="show('create')"
            ><Icon name="file" />{{ t('design.new') }}</MenuItem
          >
          <MenuItem v-if="managesTeam(team)" value="project" @select="show('project')"
            ><Icon name="folder" />{{ t('project.new') }}</MenuItem
          >
          <MenuItem v-if="writable" value="import" class="mobile-only" @select="show('import')"
            ><Icon name="upload" />{{ t('import.open') }}</MenuItem
          >
        </MenuContent>
      </Menu>
    </template>
    <NotificationCenter :key="data.user.id" :user-id="data.user.id" @refresh="emit('refresh')" />
    <Menu presentation="auto">
      <MenuTrigger class="avatar profile" :aria-label="t('settings.profile')">{{ data.user.name[0] }}</MenuTrigger>
      <MenuContent class="popup" align="end" :side-offset="10">
        <MenuItem value="profile" @select="navigate('profile')"
          ><Icon name="profile" />{{ t('settings.profile') }}</MenuItem
        >
        <MenuItem v-if="managesTeam(team) && projects.length" value="access" @select="navigate('access')"
          ><Icon name="members" />{{ t('access.members') }}</MenuItem
        >
        <MenuItem v-if="data.user.workspaceAdmin && page !== 'admin'" value="admin" @select="router.push('/admin')"
          ><Icon name="team" />{{ t('admin.title') }}</MenuItem
        >
        <MenuItem value="settings" @select="navigate('settings')"
          ><Icon name="settings" />{{ t('settings.title') }}</MenuItem
        >
        <MenuItem value="logout" @select="$emit('logout')"><Icon name="logout" />{{ t('auth.signOut') }}</MenuItem>
      </MenuContent>
    </Menu>
  </header>
</template>
