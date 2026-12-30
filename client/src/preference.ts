import { shallowRef, watch } from 'vue'

export function preference<T extends string>(key: string, choices: readonly T[], fallback: T) {
  let saved: T | null = null
  try {
    saved = localStorage.getItem('workspace:' + key) as T | null
  } catch {
    /* private browsing */
  }
  const state = shallowRef<T>(saved && choices.includes(saved) ? saved : fallback)
  watch(state, value => {
    try {
      localStorage.setItem('workspace:' + key, value)
    } catch {
      /* keep in memory */
    }
  })
  return state
}
