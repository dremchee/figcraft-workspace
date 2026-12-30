<script setup lang="ts" generic="T extends string | number">
import { computed } from 'vue'
import { Select, SelectContent, SelectItem, SelectLabel, SelectTrigger } from '@ui-sdk/vue/select'
import Icon from './Icon.vue'

const model = defineModel<T>({ required: true })
const props = defineProps<{
  label: string
  items: { value: T; label: string; lang?: string }[]
  variant?: 'setting' | 'field' | 'compact' | 'floating'
  disabled?: boolean
  required?: boolean
}>()
const selected = computed(() => props.items.find(item => item.value === model.value))
</script>

<template>
  <div class="workspace-select" :class="'select-' + (variant ?? 'field')">
    <Select
      :items="items"
      :value="model"
      :item-to-value="String"
      :disabled="disabled"
      :required="required"
      presentation="auto"
      @update:value="
        value => {
          if (value != null) model = value
        }
      "
    >
      <SelectLabel :class="{ 'sr-only': variant === 'compact' || variant === 'floating' }">{{ label }}</SelectLabel>
      <SelectTrigger type="button" class="select-trigger btn" :title="selected?.label">
        <span class="truncate" :lang="selected?.lang">{{ selected?.label }}</span>
        <Icon name="down" />
      </SelectTrigger>
      <SelectContent class="popup select-options" :align="variant === 'setting' ? 'end' : 'start'" :side-offset="6">
        <SelectItem v-for="item in items" :key="item.value" :value="item.value" :label="item.label">
          <span class="mr-auto" :lang="item.lang">{{ item.label }}</span>
          <Icon v-if="item.value === model" name="check" />
        </SelectItem>
      </SelectContent>
    </Select>
  </div>
</template>
