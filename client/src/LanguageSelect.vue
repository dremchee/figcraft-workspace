<script setup lang="ts">
import { languages, type Language } from '@workspace/shared/i18n'
import { language, t } from './i18n'
import WorkspaceSelect from './WorkspaceSelect.vue'
const names = (Object.keys(languages) as Language[]).map(value => ({ value, label: languages[value], lang: value }))
</script>

<template>
  <WorkspaceSelect
    v-model="language"
    class="language"
    variant="setting"
    :label="t('language.label')"
    :items="[{ value: 'auto', label: t('language.auto') }, ...names]"
  />
</template>
