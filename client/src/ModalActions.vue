<script setup lang="ts">
import { t } from './i18n'

defineProps<{ busy?: boolean }>()
defineEmits<{ cancel: [] }>()
</script>

<template>
  <div class="row modal-actions">
    <slot name="secondary">
      <button type="button" class="btn secondary" :disabled="busy" @click="$emit('cancel')">
        {{ t('common.cancel') }}
      </button>
    </slot>
    <slot />
  </div>
</template>
