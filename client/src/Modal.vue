<script setup lang="ts">
import { t } from './i18n.ts'
import { Dialog, DialogContent, DialogBackdrop, DialogTitle, DialogClose } from '@ui-sdk/vue/dialog'
import Icon from './Icon.vue'
defineProps<{ title: string; busy?: boolean; search?: boolean }>()
defineEmits<{ close: [] }>()
</script>
<template>
  <Dialog
    :open="true"
    @open-change="
      open => {
        if (!open && !busy) $emit('close')
      }
    "
  >
    <DialogBackdrop class="shade" />
    <DialogContent class="modal panel" :class="{ finder: search }">
      <div class="row">
        <DialogTitle :class="search ? 'sr-only' : 'mr-auto'">{{ title }}</DialogTitle>
        <slot name="search" />
        <DialogClose v-if="search" class="close-search">{{ t('common.close') }}</DialogClose>
        <DialogClose v-else :aria-label="t('common.close')" class="icon" :disabled="busy"
          ><Icon name="close"
        /></DialogClose>
      </div>
      <slot />
    </DialogContent>
  </Dialog>
</template>
