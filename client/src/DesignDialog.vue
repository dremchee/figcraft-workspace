<script setup lang="ts">
import WorkspaceSelect from './WorkspaceSelect.vue'
import { t, locale, fileSize } from './i18n.ts'
import { computed, shallowRef, useTemplateRef } from 'vue'
import { Input } from '@ui-sdk/vue/input'
import { isManager, type Design, type Project } from '@workspace/shared'
import { colors, colorNames, message, request, uploadArchive } from './catalog'
import { useRouter } from 'vue-router'
import { teamPath, projectPath } from './paths'
import Modal from './Modal.vue'
import Icon from './Icon.vue'

const router = useRouter()
const titles = {
  renameTeam: 'team.rename',
  team: 'team.new',
  project: 'project.new',
  create: 'design.new',
  rename: 'design.renameTitle',
  move: 'design.moveTitle',
  import: 'import.title',
} as const
const submitLabels = {
  renameTeam: 'common.save',
  team: 'team.create',
  project: 'project.create',
  create: 'design.create',
  rename: 'common.save',
  move: 'design.move',
  import: 'import.action',
} as const
const props = defineProps<{
  mode: keyof typeof titles
  teamId?: string
  teamName?: string
  projectId?: string
  projects: Project[]
  doc?: Design
}>()
const emit = defineEmits<{ close: []; refresh: [] }>()
const choices = computed(() =>
  props.projects.filter(
    p => (isManager(p.role) || p.role === 'editor') && (props.mode !== 'move' || props.doc?.projectId !== p.id),
  ),
)
const projectItems = computed(() => choices.value.map(p => ({ value: p.id, label: p.name })))
const target = shallowRef(choices.value.find(p => p.id === props.projectId)?.id ?? choices.value[0]?.id ?? '')
const name = shallowRef((props.mode === 'renameTeam' ? props.teamName : props.doc?.name) ?? '')
const color = shallowRef(3)
const busy = shallowRef(false)
const error = shallowRef('')
const file = shallowRef<File>()
const picker = useTemplateRef('picker')
const progress = shallowRef(0)
let upload: AbortController | undefined
function choose(next?: File) {
  if (!next || busy.value) return
  error.value = ''
  if (!/\.figcraft$/i.test(next.name)) error.value = t('errors.extension')
  else if (next.size > 50 * 1024 * 1024) error.value = t('errors.tooLarge')
  file.value = error.value ? undefined : next
  if (picker.value) picker.value.value = ''
}
async function submit() {
  if (
    busy.value ||
    (['create', 'import', 'move'].includes(props.mode) && !choices.value.some(p => p.id === target.value))
  )
    return
  busy.value = true
  error.value = ''
  try {
    const value = name.value.trim()
    const { mode, doc, teamId } = props
    if (mode === 'renameTeam' && teamId) {
      await request({ action: mode, teamId, name: value })
      emit('refresh')
      return emit('close')
    }
    if (mode === 'team') {
      const team = await request({ action: mode, name: value })
      return await router.push(teamPath(team.id))
    }
    if (mode === 'project' && teamId) {
      const folder = await request({ action: mode, teamId, name: value, color: color.value })
      return await router.push(projectPath(folder.id))
    }
    if (mode === 'rename' && doc) {
      await request({ action: mode, fileId: doc.id, name: value })
      emit('refresh')
      return emit('close')
    }
    const projectId = target.value
    if (mode === 'move' && doc) await request({ action: mode, fileId: doc.id, projectId })
    if (mode === 'create') await request({ action: mode, projectId, name: value })
    if (mode === 'import' && file.value) {
      progress.value = 0
      upload = new AbortController()
      await uploadArchive(
        file.value,
        projectId,
        n => {
          progress.value = n
        },
        upload.signal,
      )
    }
    const path = projectPath(projectId)
    if (router.currentRoute.value.path === path) {
      emit('refresh')
      emit('close')
    } else await router.push(path)
  } catch (e) {
    error.value = message(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <Modal :title="t(titles[mode])" :busy="busy" @close="emit('close')">
    <form @submit.prevent="submit">
      <template v-if="mode === 'import'">
        <input ref="picker" hidden type="file" accept=".figcraft" @change="choose(picker?.files?.[0])" />
        <button
          type="button"
          class="drop w-full"
          :disabled="busy"
          @click="picker?.click()"
          @dragover.prevent
          @drop.prevent="choose($event.dataTransfer?.files[0])"
        >
          <Icon name="upload" />
          <span>{{ file?.name || t('import.drop') }}</span>
          <small>{{ file ? fileSize(file.size) : t('import.choose') }}</small>
        </button>
        <div v-if="busy">
          <progress :value="progress" max="100" class="w-full" />
          <p role="status">
            {{
              progress === 100
                ? t('import.processing')
                : t('import.progress', { percent: (progress / 100).toLocaleString(locale, { style: 'percent' }) })
            }}
          </p>
        </div>
      </template>
      <template v-else-if="mode === 'move'">
        <p>{{ doc?.name }}</p>
        <div class="move-options">
          <button
            v-for="p in projects.filter(item => choices.includes(item) || item.id === doc?.projectId)"
            :key="p.id"
            type="button"
            class="row w-full"
            :disabled="busy || p.id === doc?.projectId"
            :aria-pressed="target === p.id"
            @click="target = p.id"
          >
            <Icon name="folder" /><span class="mr-auto truncate">{{ p.name }}</span>
            <small v-if="p.id === doc?.projectId">{{ t('project.current') }}</small><Icon
              v-else-if="p.id === target"
              name="check"
            />
          </button>
        </div>
      </template>
      <label v-else>
        {{
          mode === 'team' || mode === 'renameTeam'
            ? t('team.name')
            : mode === 'project'
              ? t('project.name')
              : mode === 'rename'
                ? t('design.newName')
                : t('design.name')
        }}
        <Input
          v-model="name"
          :aria-label="mode === 'create' ? t('design.name') : t('common.name')"
          :placeholder="t('common.name')"
          maxlength="120"
          required
          autofocus
        />
      </label>
      <p v-if="mode === 'team'">{{ t('team.hint') }}</p>
      <template v-if="mode === 'project'">
        <label>{{ t('project.color') }}</label>
        <div class="row swatches">
          <button
            v-for="(hex, i) in colors"
            :key="hex"
            type="button"
            :aria-pressed="color === i"
            :aria-label="t(colorNames[i]!)"
            :style="{ background: hex }"
            @click="color = i"
          >
            <Icon v-if="color === i" name="check" />
          </button>
        </div>
      </template>
      <WorkspaceSelect
        v-if="mode === 'create' || mode === 'import'"
        v-model="target"
        :label="t('project.label')"
        :items="projectItems"
        required
        :disabled="busy"
      />
      <p v-if="mode === 'move'">{{ t('design.moveWarning') }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="row justify-end">
        <button
          v-if="busy && mode === 'import' && progress < 100"
          type="button"
          class="btn secondary"
          @click="upload?.abort()"
        >
          {{ t('import.cancel') }}
        </button>
        <template v-else>
          <button type="button" class="btn secondary" :disabled="busy" @click="emit('close')">
            {{ t('common.cancel') }}
          </button>
          <button
            type="submit"
            class="btn primary"
            :disabled="busy || (mode === 'import' ? !file : mode !== 'move' && !name.trim())"
          >
            {{ t(submitLabels[mode]) }}
          </button>
        </template>
      </div>
    </form>
  </Modal>
</template>
