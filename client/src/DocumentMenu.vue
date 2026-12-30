<script setup lang="ts">
import { t } from './i18n.ts'
import { MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@ui-sdk/vue/menu'
import { isManager, type AccessRole } from '@workspace/shared'
import { viewPath } from './paths'
import { useRouter } from 'vue-router'
import Icon from './Icon.vue'
defineProps<{ role: AccessRole; movable: boolean; id: string; context: boolean }>()
defineEmits<{ desktop: []; disconnect: []; dialog: [action: 'share' | 'rename' | 'move'] }>()
const router = useRouter()
</script>
<template>
  <MenuTrigger :aria-label="t('common.actions')" class="more icon"><Icon name="more" /></MenuTrigger>
  <MenuContent class="popup" :align="context ? 'start' : 'end'" :side-offset="context ? 2 : 8">
    <MenuItem value="desktop" @select="$emit('desktop')"><Icon name="desktop" />{{ t('viewer.desktop') }}</MenuItem>
    <MenuItem value="view" @select="router.push(viewPath(id))"><Icon name="eye" />{{ t('viewer.preview') }}</MenuItem>
    <MenuItem value="share" @select="$emit('dialog', 'share')"><Icon name="link" />{{ t('share.title') }}</MenuItem>
    <MenuSeparator />
    <MenuItem v-if="isManager(role) || role === 'editor'" value="rename" @select="$emit('dialog', 'rename')"
      ><Icon name="edit" />{{ t('design.rename') }}</MenuItem
    >
    <MenuItem v-if="isManager(role) && movable" value="move" @select="$emit('dialog', 'move')"
      ><Icon name="folder" />{{ t('design.move') }}</MenuItem
    >
    <MenuItem class="danger" value="disconnect" @select="$emit('disconnect')"
      ><Icon name="logout" />{{ t('session.disconnect') }}</MenuItem
    >
  </MenuContent>
</template>
