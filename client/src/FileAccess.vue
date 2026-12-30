<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import type { Catalog, Design, ProjectRole } from '@workspace/shared'
import { t } from './i18n'
import { labels, message, request } from './catalog'
import { managePath } from './paths'
import WorkspaceSelect from './WorkspaceSelect.vue'
import Icon from './Icon.vue'

const props = defineProps<{ doc: Design; data: Catalog }>()
const emit = defineEmits<{ refresh: [] }>()
const expanded = shallowRef(false)
const busy = shallowRef(false)
const error = shallowRef('')
const teamId = computed(() => props.data.projects.find(p => p.id === props.doc.projectId)?.teamId)
const people = computed(() => {
  const grants = new Map(
    props.data.grants.filter(g => g.projectId === props.doc.projectId).map(g => [g.userId, g.role]),
  )
  const overrides = new Map(props.data.fileGrants.filter(g => g.fileId === props.doc.id).map(g => [g.userId, g.role]))
  return props.data.members
    .filter(p => p.teamId === teamId.value && !p.owner && !p.admin)
    .map(p => ({
      ...p,
      base: grants.get(p.id),
      value: overrides.has(p.id) ? (overrides.get(p.id) ?? ('none' as const)) : ('inherit' as const),
    }))
})
const items = computed(() => [
  { value: 'inherit' as const, label: t('access.inherit') },
  ...(['editor', 'commenter', 'viewer'] as const).map(value => ({ value, label: t(labels[value]) })),
  { value: 'none' as const, label: t('access.none') },
])
async function setRole(userId: string, value: ProjectRole | 'none' | 'inherit') {
  busy.value = true
  error.value = ''
  try {
    await request({ action: 'fileRole', fileId: props.doc.id, userId, role: value === 'none' ? null : value })
    emit('refresh')
  } catch (e) {
    error.value = message(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section class="file-access">
    <button class="row w-full" :aria-expanded="expanded" @click="expanded = !expanded">
      <Icon name="members" /><strong class="mr-auto">{{ t('access.file') }}</strong
      ><Icon :name="expanded ? 'down' : 'next'" />
    </button>
    <template v-if="expanded">
      <p>{{ t('access.fileHint') }}</p>
      <div class="people">
        <div v-for="person in people" :key="person.id" class="row">
          <div class="mr-auto min-w-0">
            <strong class="block truncate">{{ person.name }}</strong>
            <p class="truncate" :title="person.email">{{ person.email }}</p>
            <p>{{ t('project.label') }} · {{ person.base ? t(labels[person.base]) : t('access.none') }}</p>
          </div>
          <WorkspaceSelect
            variant="compact"
            :items="items"
            :model-value="person.value"
            :disabled="busy"
            :label="t('access.roleFor', { email: person.email })"
            @update:model-value="setRole(person.id, $event)"
          />
        </div>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <RouterLink v-if="teamId" class="link" :to="managePath(teamId)">{{ t('team.manage') }}</RouterLink>
    </template>
  </section>
</template>
<style scoped>
.file-access {
  border-block: 1px solid var(--line);
  padding-block: 4px;
}
.file-access > button {
  padding: 9px 0;
  gap: 9px;
}
.file-access svg {
  color: var(--muted);
  width: 17px;
}
.modal .file-access p {
  font-size: 13px;
}
.people {
  max-height: 32dvh;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.people > .row {
  padding: 10px 0;
  gap: 6px;
  border-bottom: 1px solid var(--line);
}
.people .select-compact {
  max-width: 51%;
  flex: none;
}
.file-access .link {
  display: inline-block;
  padding-block: 10px;
  font-size: 13px;
}
</style>
