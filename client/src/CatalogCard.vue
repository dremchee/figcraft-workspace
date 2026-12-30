<script setup lang="ts">
import { t, fileSize } from './i18n.ts'
import { projectPath, viewPath } from './paths'
import { computed } from 'vue'
import { Menu, MenuContextTrigger } from '@ui-sdk/vue/menu'
import type { Design, Project } from '@workspace/shared'
import { ago, date, timeOf } from './catalog'
import { designRole } from './preferences'
import Thumbnail from './Thumbnail.vue'
import DocumentMenu from './DocumentMenu.vue'

const props = defineProps<{ doc: Design; folder: Project; list: boolean; movable: boolean }>()
const emit = defineEmits<{ open: []; desktop: []; disconnect: []; dialog: [action: 'share' | 'rename' | 'move'] }>()
const elapsed = computed(() => ago(timeOf(props.doc)))
</script>
<template>
  <Menu presentation="auto">
    <MenuContextTrigger>
      <template #render="{ props: trigger, state }">
        <article v-bind="trigger">
          <a
            class="cover"
            :href="viewPath(doc.id)"
            :aria-label="t('catalog.open', { name: doc.name })"
            @click.exact.prevent="emit('open')"
          >
            <Thumbnail :doc="doc">
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                stroke="currentColor"
                fill="none"
                stroke-width="1.5"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <path d="M6 2v20M18 2v20M2 6h20M2 18h20" />
              </svg>
            </Thumbnail>
          </a>
          <div class="caption">
            <h2 class="truncate" :title="doc.name">
              <a :href="viewPath(doc.id)" tabindex="-1" @click.exact.prevent="emit('open')">{{ doc.name }}</a>
            </h2>
            <div class="metadata">
              <RouterLink class="project-name truncate" :title="folder.name" :to="projectPath(doc.projectId)">{{
                folder.name
              }}</RouterLink>
              <time
                :datetime="timeOf(doc)"
                :title="
                  t(doc.openedAt ? 'catalog.opened' : 'catalog.added', { date: date.format(new Date(timeOf(doc))) })
                "
              >
                <template v-if="list">{{ doc.openedAt ? elapsed : '—' }}</template>
                <template v-else>
                  <span class="desktop-only">{{ elapsed }}</span><span class="mobile-only">{{
                    ago(timeOf(doc), true)
                  }}</span>
                </template>
              </time>
            </div>
            <p v-if="list" class="size">{{ doc.bytes ? fileSize(doc.bytes) : '—' }}</p>
            <DocumentMenu
              :context="state.open"
              :id="doc.id"
              :role="designRole(doc, folder)"
              :movable="movable"
              @desktop="emit('desktop')"
              @dialog="emit('dialog', $event)"
              @disconnect="emit('disconnect')"
            />
          </div>
        </article>
      </template>
    </MenuContextTrigger>
  </Menu>
</template>
