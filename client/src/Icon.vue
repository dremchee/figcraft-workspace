<script setup lang="ts">
const paths = {
  lock: 'M6 10h12a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  unlock: 'M6 10h12a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM8 10V7a4 4 0 0 1 8-1M12 14v3',
  more: 'M4 12h0M12 12h0M20 12h0',
  bell: 'M6 9a6 6 0 0 1 12 0c0 3.5.7 5.2 2 7v1H4v-1c1.3-1.8 2-3.5 2-7ZM10 20a2.5 2.5 0 0 0 4 0',
  checks: 'M2 12l4 4 9-10M9 14l3 3 10-11',
  newFolder: 'M2 5h8l2 3h10v12H2zM12 11v6M9 14h6',
  back: 'M20 12H4m7-7-7 7 7 7',
  team: 'M4 20V8h4V4h8v4h4v12zM8 8v12M16 8v12M12 8v1m0 3v1m0 4v3',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l4 2',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  sort: 'M5 4v16m-3-3 3 3 3-3M10 5h12M10 9h9M10 13h6M10 17h3',
  add: 'M12 4v16M4 12h16',
  file: 'M14 3H5v18h9M14 3l5 5v3M14 3v5h5M18 14v7M14.5 17.5h7',
  check: 'M4 12l5 5L20 6',
  link: 'M9 15l6-6M7 11 5 13a4 4 0 0 0 6 6l2-2M11 7l2-2a4 4 0 0 1 6 6l-2 2',
  edit: 'M4 16 17 3l4 4-13 13-5 1zM14 6l4 4',
  profile: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0M6 18c1-6 11-6 12 0',
  settings: 'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  logout: 'M10 3H4v18h6M9 12h12m-5-5 5 5-5 5',
  next: 'M9 6l6 6-6 6',
  search: 'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5',
  down: 'M6 9l6 6 6-6',
  members: 'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M3 20c0-7 14-7 14 0m2-14v6m-3-3h6',
  list: 'M8 5h13M8 12h13M8 19h13M3 5h.3M3 12h.3M3 19h.3',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  folder: 'M2 5h8l2 3h10v12H2z',
  close: 'M5 5l14 14M19 5 5 19',
  desktop: 'M3 4h18v13H3zM12 17v4M8 21h8',
  web: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3q-8 9 0 18M12 3q8 9 0 18',
}
defineProps<{ name: keyof typeof paths }>()
</script>
<template>
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="paths[name]" />
  </svg>
</template>
