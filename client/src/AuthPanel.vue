<script setup lang="ts">
import { t } from './i18n.ts'
import { useRoute, useRouter } from 'vue-router'
import { projectPath } from './paths'
import LanguageSelect from './LanguageSelect.vue'
import { computed, onMounted, shallowRef } from 'vue'
import { Button } from '@ui-sdk/vue/button'
import type { Person, ProjectRole } from '@workspace/shared'
import { labels, message, request } from './catalog'

const props = defineProps<{ user?: Person }>()
const emit = defineEmits<{ logout: [] }>()
interface Offer {
  email: string
  team: string
  project: string
  role: ProjectRole
  registered: boolean
}
import Icon from './Icon.vue'
const reveal = shallowRef(false)
const route = useRoute()
const router = useRouter()
const invitation = route.name === 'invite'
const token = route.hash.slice(1)
const offer = shallowRef<Offer>()
const email = shallowRef('')
const name = shallowRef('')
const password = shallowRef('')
const busy = shallowRef(false)
const error = shallowRef<unknown>()
const registering = computed(() => offer.value && !offer.value.registered && !props.user)
onMounted(async () => {
  if (!invitation) return
  try {
    offer.value = await request<Offer>({ action: 'lookup', token })
    email.value = offer.value.email
  } catch (e) {
    error.value = e
  }
})
async function submit() {
  if (busy.value || (invitation && (!offer.value || (props.user && props.user.email !== offer.value.email)))) return
  busy.value = true
  error.value = ''
  try {
    if (!props.user) {
      await request(
        registering.value
          ? { action: 'register', token, name: name.value, password: password.value }
          : { action: 'login', email: email.value, password: password.value },
      )
    }
    if (offer.value) {
      const { id } = await request({ action: 'accept', token })
      await router.replace(projectPath(id))
    } else location.reload()
  } catch (e) {
    error.value = e
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <main class="login">
    <form class="panel" @submit.prevent="submit">
      <h1>{{ registering ? t('auth.register') : invitation ? t('auth.invitation') : t('auth.title') }}</h1>
      <p v-if="offer">{{ offer.team }} · {{ offer.project }} · {{ t(labels[offer.role]) }}</p>
      <template v-if="!invitation || offer">
        <template v-if="!user">
          <label for="email">{{ t('auth.email') }}</label>
          <input id="email" v-model.trim="email" type="email" autocomplete="email" :readonly="!!offer" required />
          <template v-if="registering">
            <label for="name">{{ t('auth.name') }}</label>
            <input id="name" v-model.trim="name" maxlength="120" autocomplete="name" required />
          </template>
          <label for="password">{{ t('auth.password') }}</label>
          <div class="password">
            <input
              id="password"
              v-model="password"
              :type="reveal ? 'text' : 'password'"
              minlength="12"
              maxlength="128"
              required
              :aria-describedby="registering ? 'password-hint' : undefined"
              :autocomplete="registering ? 'new-password' : 'current-password'"
            />
            <button
              type="button"
              class="icon"
              :aria-label="reveal ? t('auth.hidePassword') : t('auth.showPassword')"
              :title="reveal ? t('auth.hidePassword') : t('auth.showPassword')"
              @click="reveal = !reveal"
            >
              <Icon :name="reveal ? 'eyeOff' : 'eye'" />
            </button>
          </div>
          <small v-if="registering" id="password-hint">{{ t('auth.passwordHint') }}</small>
        </template>
        <p v-if="user && user.email !== offer?.email">
          {{ t('auth.wrongAccount', { email: offer?.email ?? '', user: user.email }) }}
        </p>
        <Button v-else class="btn primary w-full" type="submit" :disabled="busy">
          {{
            registering
              ? t('auth.registerAccept')
              : user
                ? t('auth.accept')
                : offer
                  ? t('auth.signInAccept')
                  : t('auth.signIn')
          }}
        </Button>
        <button
          v-if="user"
          type="button"
          class="btn w-full"
          :class="user.email !== offer?.email ? 'primary' : 'secondary'"
          @click="emit('logout')"
        >
          {{ t('auth.switchAccount') }}
        </button>
      </template>
      <p v-else-if="!error">{{ t('auth.checkInvite') }}</p>
      <p v-if="error" role="alert">{{ message(error) }}</p>
      <RouterLink v-if="invitation" class="btn secondary w-full" to="/">{{ t('auth.back') }}</RouterLink>
      <p v-else>{{ t('auth.inviteOnly') }}</p>
      <LanguageSelect />
    </form>
  </main>
</template>
