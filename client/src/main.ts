import '@fontsource-variable/inter/index.css'
import { createApp } from 'vue'
import { RouterView } from 'vue-router'
import 'virtual:uno.css'
import './workspace.css'
import './preferences'
import { languageReady } from './i18n'
import { router } from './router'

const app = createApp(RouterView).use(router)
void Promise.all([languageReady, router.isReady()]).then(() => app.mount('#app'))
