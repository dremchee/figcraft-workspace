<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import type { Catalog, Design, ProjectRole } from '@workspace/shared'
import { t } from './i18n'
import { labels, message, request } from './catalog'
import { managePath } from './paths'
import WorkspaceRow from './WorkspaceRow.vue'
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
        <WorkspaceRow
          v-for="person in people"
          :key="person.id"
          class="person member"
          :name="person.name"
          :detail="person.email"
        >
          <template #meta>
            <p>{{ t('project.label') }} · {{ person.base ? t(labels[person.base]) : t('access.none') }}</p>
          </template>
          <WorkspaceSelect
            variant="compact"
            :items="items"
            :model-value="person.value"
            :disabled="busy"
            :label="t('access.roleFor', { email: person.email })"
            @update:model-value="setRole(person.id, $event)"
          />
        </WorkspaceRow>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <RouterLink v-if="teamId" class="row manage-link" :to="managePath(teamId)"
        >{{ t('team.manage') }}<Icon name="next"
      /></RouterLink>
    </template>
  </section>
</template>
<style scoped>
.file-access {
  border-block: 1px solid var(--line);
  padding-block: 4px;
}
.file-access > button,
.manage-link {
  min-height: 44px;
  padding: 8px;
  gap: 9px;
  border-radius: 8px;
}
.file-access > button:hover,
.manage-link:hover {
  background: var(--soft);
}
.manage-link {
  justify-content: space-between;
  font-weight: 500;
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
  container-type: inline-size;
}
.people .person {
  padding-inline: 0;
}
.people .person + .person::before {
  inset-inline: 0;
}
</style>
