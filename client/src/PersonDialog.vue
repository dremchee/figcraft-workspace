<script setup lang="ts">
import Modal from './Modal.vue'
import ModalActions from './ModalActions.vue'
import WorkspaceRow from './WorkspaceRow.vue'

defineProps<{
  person: { name: string; email: string }
  title: string
  action?: string
  destructive?: boolean
  busy: boolean
  error?: string
}>()
defineEmits<{ close: []; confirm: [] }>()
</script>

<template>
  <Modal :title="title" :busy="busy" @close="$emit('close')">
    <WorkspaceRow class="identity" :name="person.name" :detail="person.email" />
    <slot />
    <p v-if="error" role="alert">{{ error }}</p>
    <ModalActions :busy="busy" @cancel="$emit('close')">
      <button
        type="button"
        class="btn"
        :class="destructive ? 'destructive' : 'primary'"
        :disabled="busy"
        @click="$emit('confirm')"
      >
        {{ action ?? title }}
      </button>
    </ModalActions>
  </Modal>
</template>
