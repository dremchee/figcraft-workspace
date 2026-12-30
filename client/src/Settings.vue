<script setup lang="ts">
import { teamPath } from './paths'
import { computed } from 'vue'
import { t } from './i18n.ts'
import WorkspaceSelect from './WorkspaceSelect.vue'
import LanguageSelect from './LanguageSelect.vue'
import { managesTeam, type Catalog, type Team } from '@workspace/shared'
import { destinations, destination, themes, theme } from './preferences'
import Icon from './Icon.vue'
defineProps<{ data: Catalog; team?: Team; hasProjects: boolean; profile: boolean }>()
defineEmits<{ profile: []; access: []; logout: [] }>()
const openingModes = computed(() =>
  (Object.keys(destinations) as (keyof typeof destinations)[]).map(value => ({ value, label: t(destinations[value]) })),
)
</script>
<template>
  <section v-if="profile" class="account">
    <div class="account-user row">
      <span class="avatar">{{ data.user.name[0] }}</span>
      <div class="min-w-0">
        <strong>{{ data.user.name }}</strong>
        <p class="truncate">{{ data.user.email }}</p>
      </div>
    </div>
    <h3>{{ t('nav.teams') }}</h3>
    <RouterLink v-for="team in data.teams" :key="team.id" class="team-link row" :to="teamPath(team.id)">
      <Icon name="team" /><span class="mr-auto truncate">{{ team.name }}</span
      ><Icon name="next" />
    </RouterLink>
    <div class="account-exit">
      <button class="row w-full danger" @click="$emit('logout')">
        <Icon name="logout" />{{ t('auth.signOutAccount') }}
      </button>
    </div>
  </section>
  <template v-else>
    <button class="setting row w-full text-left" @click="$emit('profile')">
      <span class="avatar">{{ data.user.name[0] }}</span>
      <div class="mr-auto min-w-0">
        <strong>{{ data.user.name }}</strong>
        <p>{{ team?.owner ? t('settings.teamOwner') : team?.admin ? t('role.admin') : t('settings.teamMember') }}</p>
      </div>
      <Icon name="next" />
    </button>
    <LanguageSelect class="setting" />
    <div class="setting preference">
      <strong>{{ t('settings.theme') }}</strong>
      <div class="segments">
        <button v-for="(label, key) in themes" :key="key" :aria-pressed="theme === key" @click="theme = key">
          {{ t(label) }}
        </button>
      </div>
      <p v-if="theme === 'system'">
        <span class="desktop-only">{{ t('settings.followDevice') }}</span><span class="mobile-only">{{
          t('settings.themeHint')
        }}</span>
      </p>
      <p v-else>{{ t('settings.thisDevice') }}</p>
    </div>
    <WorkspaceSelect
      v-model="destination"
      class="setting"
      variant="setting"
      :label="t('settings.openWith')"
      :items="openingModes"
    />
    <button v-if="managesTeam(team)" class="setting row w-full justify-between" @click="$emit('access')">
      {{ t('settings.members') }}<Icon name="next" />
    </button>
  </template>
</template>
