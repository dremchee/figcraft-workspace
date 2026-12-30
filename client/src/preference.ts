import { shallowRef, watch } from 'vue'

export function preference<T extends string>(
  key: string,
  choices: readonly T[],
  fallback: T,
  legacy?: Partial<Record<string, T>>,
) {
  let saved: T | null = null
  try {
    const name = 'workspace:' + key
    saved = localStorage.getItem(name) as T | null
    if (saved && legacy && Object.hasOwn(legacy, saved)) {
      saved = legacy[saved] ?? fallback
      localStorage.setItem(name, saved)
    }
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
