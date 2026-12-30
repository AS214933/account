<script setup>
import {
  ArrowLeft,
  ArrowRight,
  Fingerprint,
  MailCheck,
  UserRound,
  ShieldAlert,
  CircleCheck,
  LoaderCircle
} from '@lucide/vue'
import { flowAt } from '~~/shared/portal'
// Keep the first login and OAuth bundle small. These stages are only reached
// after the executor answers with the corresponding challenge.
const AuthenticatorStep = defineAsyncComponent(() => import('./AuthenticatorStep.vue'))
const CaptchaStage = defineAsyncComponent(() => import('./CaptchaStage.vue'))
const PromptFields = defineAsyncComponent(() => import('./PromptFields.vue'))
const SetupDevice = defineAsyncComponent(() => import('./SetupDevice.vue'))
const props = defineProps({ kind: { type: String, required: true }, resume: Boolean })
const { kind, resume } = props
const auth = useAuthStore()
const route = useRoute()
const config = useRuntimeConfig().public
const nuxt = useNuxtApp()
const incoming = nuxt.$incomingQuery()
const query = flowQuery(incoming)
const continuation = handoff(incoming)
const hasToken = new URLSearchParams(query).has('flow_token')
const {
  challenge: c,
  error,
  busy,
  complete,
  interrupted,
  begin,
  submit,
  notifyDevice
} = useFlow(kind, { resume, query })
const native = nativeUrl(kind, query)
const started = ref(false)
const confirmation = hasToken || (kind === 'logout' && !resume)
const stage = computed(() => c.value?.component)
const emailConsent = computed(
  () =>
    hasToken &&
    ['register', 'internal', 'email'].includes(kind) &&
    stage.value === 'ak-stage-consent' &&
    !c.value?.permissions?.length &&
    !c.value?.additional_permissions?.length
)
const title = computed(() =>
  interrupted.value
    ? '请在另一个标签页继续'
    : !started.value && hasToken
      ? '确认邮件链接'
      : emailConsent.value
        ? '确认邮箱地址'
        : stageTitle(kind, c.value)
)
useHead(() => ({ title: title.value }))
const setup = setupKinds.includes(kind)
const login = kind === 'login'
// Only a same-tab switch to the manual passkey page may inherit this choice.
// Do not accept it from a URL, remember a username, or persist it across visits.
const passkeyChoice = useState('passkey-session-choice', () => false)
const remember = ref(kind === 'passkey' && passkeyChoice.value)
passkeyChoice.value = false
const sessionNotice = useState('session-notice', () => '')
const choosingSession = ref(false)
let sessionChoice = null
const showRemember = computed(
  () =>
    (login && ['ak-stage-identification', 'ak-stage-password'].includes(stage.value)) ||
    (kind === 'passkey' && stage.value === validateStage)
)
const { available: autofill, cancel: cancelAutofill } = usePasskeyAutofill(
  computed(() => (login ? c.value : null)),
  busy,
  submitLogin
)
const recovery = recoveryKinds.includes(kind)
const back = setup
  ? mfaSetupKinds.includes(kind)
    ? '/account/mfa'
    : '/account/profile'
  : (recovery ? '/recover' : '/login') + continuation
const field = ref('')
const password = ref('')
const captchaToken = ref('')
const captchaAttempts = ref(0)
const captchaKey = ref(0)
const step = ref(0)
const processing = ref(false)
const prompt = ref(null)
const autoForm = ref(null)
const form = ref(null)
const result = ref(null)
const retryAfter = ref(0)
let timer
const providers = computed(() => loginProviders(c.value, config.loginSources))
const isEmailOnly = computed(() => uidLabel(c.value) === '邮箱')
const redirectUrl = computed(() => safeLink(c.value?.url, window.location.origin, true))
const launchUrl = computed(() => safeLink(c.value?.application_launch_url, window.location.origin, true))
const issues = computed(() =>
  stage.value === 'ak-stage-flow-error'
    ? []
    : Object.keys(c.value?.response_errors ?? {})
        .map((k) => errorsFor(c.value, k))
        .filter(Boolean)
)
const messages = computed(() =>
  stage.value === 'ak-stage-flow-error' ? [] : c.value?.flow_info?.messages || []
)
const permissions = computed(() => [
  ...(c.value?.permissions || []),
  ...(c.value?.additional_permissions || [])
])
const buttonText = computed(() => {
  if (stage.value === 'ak-stage-password') return '登录'
  if (stage.value === 'ak-stage-consent') return emailConsent.value ? '确认邮箱并继续' : '同意并继续'
  if (stage.value === 'ak-stage-identification') return c.value.password_fields ? '登录' : '继续'
  if (kind === 'changeEmail' || kind === 'phone')
    return c.value?.fields?.some((f) => f.field_key.endsWith('_code')) ? '确认更改' : '发送验证码'
  if (kind === 'settings' || kind === 'password') return '保存更改'
  if (kind === 'unlink') return '确认解绑'
  return '继续'
})
const onStart = () => {
  if (busy.value) return
  if (started.value) remember.value = false
  sessionChoice = null
  sessionNotice.value = ''
  started.value = true
  return begin()
}
onMounted(() => {
  if (!confirmation) onStart()
})
onBeforeUnmount(() => clearInterval(timer))

watch(c, async (next) => {
  if (!next) return
  step.value++
  field.value = next.pending_user_identifier || ''
  password.value = ''
  captchaToken.value = ''
  processing.value = false
  if (next.component === 'ak-stage-user-login' && sessionChoice !== null) {
    // Consume the choice once, only on the stage that sets session expiry.
    // A repeated challenge or failed POST falls back to the explicit buttons.
    const remember_me = sessionChoice
    sessionChoice = null
    if (!Object.keys(next.response_errors ?? {}).length) {
      choosingSession.value = true
      try {
        await submit({ remember_me })
      } finally {
        choosingSession.value = false
      }
      return
    }
  }
  if (next.component === 'xak-flow-redirect') {
    const out = destination({
      kind,
      redirect: next,
      resume,
      user: auth.user,
      returnTo: route.query.returnTo,
      origin: window.location.origin
    })
    if (out.href) {
      if (out.href === window.location.href) error.value = '无法返回原页面，请重新打开应用。'
      else window.location.replace(out.href)
    } else if (out.error || auth.error) error.value = auth.error || out.error
    else if (out.message) result.value = out
    else {
      if (sessionChoice === true && out.path.startsWith('/account/')) {
        sessionNotice.value = '已登录。身份服务未提供延长会话选项，本次会话使用默认时长。'
      }
      await navigateTo(out.path, { replace: true })
    }
    return
  }
  if (next.component === 'ak-stage-email') {
    retryAfter.value = 60
    clearInterval(timer)
    timer = setInterval(() => {
      if (--retryAfter.value <= 0) clearInterval(timer)
    }, 1000)
  }
  await nextTick()
  if (next.component === 'ak-stage-autosubmit' && redirectUrl.value && autoForm.value) {
    HTMLFormElement.prototype.submit.call(autoForm.value)
  }
  if (['ak-stage-identification', 'ak-stage-password'].includes(next.component)) {
    form.value?.querySelector('input:not([type=hidden])')?.focus({ preventScroll: true })
  }
})

function submitLogin(payload) {
  if (busy.value || interrupted.value || complete.value) return
  cancelAutofill()
  if (showRemember.value) sessionChoice = remember.value
  return submit(payload)
}

async function answer() {
  if (busy.value || processing.value) return
  const payload = {}
  switch (stage.value) {
    case 'ak-stage-identification':
      if (!field.value.trim()) {
        error.value = '请填写' + uidLabel(c.value) + '。'
        return
      }
      payload.uid_field = field.value.trim()
      if (c.value.password_fields) payload.password = password.value
      if (c.value.captcha_stage) {
        if (!captchaToken.value) {
          error.value = '请先完成安全验证。'
          return
        }
        payload.captcha_token = captchaToken.value
      }
      break
    case 'ak-stage-password':
      payload.password = password.value
      break
    case 'ak-stage-consent':
      payload.token = c.value.token
      break
    case 'ak-stage-prompt': {
      const body = prompt.value?.collect()
      if (!body) return
      Object.assign(payload, body)
      break
    }
    default:
      return
  }
  if (showRemember.value) return submitLogin(payload)
  await submit(payload)
}
async function verifyCaptcha(token) {
  if (!token || busy.value || captchaAttempts.value >= 3) return
  captchaAttempts.value++
  await submit({ token })
  if (stage.value === 'ak-stage-captcha' && error.value) captchaKey.value++
}
function restartCaptcha() {
  captchaAttempts.value = 0
  captchaKey.value++
  error.value = ''
}
function retry() {
  if (complete.value) return window.location.reload()
  if (!c.value) return onStart()
  error.value = ''
}
function startSource(provider) {
  cancelAutofill()
  // Authentik owns source state and carries provider-initiated continuations through OAuth.
  // In particular do not overwrite next with a generic portal URL on an app login.
  const url = new URL(provider.href)
  if (!resume && !new URLSearchParams(query).has('next') && !url.searchParams.has('next')) {
    url.searchParams.set('next', accountReturn(route.query.returnTo) || '/account/profile')
  }
  window.location.assign(url.href)
}
const passkeyHref = computed(() =>
  resume && c.value?.passwordless_url
    ? safeLink(c.value.passwordless_url)
    : '/login/passkey' + continuation
)
async function openPasskey(event) {
  if (busy.value) return event.preventDefault()
  cancelAutofill()
  const url = new URL(passkeyHref.value, window.location.origin)
  if (!remember.value || flowAt(url.pathname) !== 'passkey' || url.searchParams.has('h11_native')) return
  event.preventDefault()
  passkeyChoice.value = true
  // navigateTo can resolve before the next page's async setup has mounted.
  // Consume the flag in that setup, and clear it on a redirect or navigation error.
  const clear = () => {
    passkeyChoice.value = false
  }
  const off = nuxt.hooks.hookOnce('page:finish', clear)
  let reached = false
  try {
    reached = !(await navigateTo(url.pathname + url.search + url.hash))
  } finally {
    if (!reached) {
      off()
      clear()
    }
  }
}
function cancelConsent() {
  window.location.replace('/flows/-/cancel/?next=' + encodeURIComponent('/account/applications'))
}
</script>

<template>
  <div class="stack flow" :aria-busy="busy">
    <div class="heading">
      <CircleCheck v-if="result" class="accent" :size="34" />
      <ShieldAlert v-else-if="stage === 'ak-stage-access-denied'" class="error" :size="32" />
      <MailCheck
        v-else-if="
          stage === 'ak-stage-email' ||
          stage === 'ak-stage-authenticator-email' ||
          (!started && hasToken)
        "
        class="accent"
        :size="32"
      />
      <h1>{{ result?.message || title }}</h1>
      <p class="muted" v-if="stage === 'ak-stage-identification' && login">
        {{ c.application_pre ? '继续前往 ' + c.application_pre : '使用你的 Hyperion 11 账号' }}
      </p>
      <p v-if="stage === 'ak-stage-password' && c.pending_user" class="hint">
        <UserRound :size="16" /> {{ c.pending_user }}
        <button v-if="!resume" type="button" class="link push" :disabled="busy" @click="onStart">
          切换账号
        </button>
      </p>
    </div>
    <div v-if="error" class="alert" role="alert">
      {{ error }}
      <button v-if="!busy && !complete" class="link" type="button" @click="retry">
        {{ c ? '关闭' : '重试' }}
      </button>
    </div>
    <div v-for="msg in issues" :key="msg" class="alert" role="alert">{{ msg }}</div>
    <p
      v-for="(m, i) in messages"
      :key="i"
      :class="m.level === 'error' ? 'alert' : 'notice'"
      :role="m.level === 'error' ? 'alert' : 'status'"
    >
      {{ m.message }}
    </p>

    <template v-if="interrupted">
      <p class="muted">浏览器中的另一个页面已开始新的验证。为避免提交到错误的步骤，这里的表单已关闭。</p>
      <a class="link" href="/">返回账号中心</a>
    </template>
    <template v-else-if="!started && confirmation">
      <p class="muted">
        {{
          hasToken
            ? '仅在你本人发起此操作时继续。点击后将验证这封邮件中的一次性链接。'
            : '确定要在此浏览器退出 Hyperion 11 吗？'
        }}
      </p>
      <button class="primary" type="button" @click="onStart">
        {{ hasToken ? '验证并继续' : '确认退出' }}
      </button>
      <NuxtLink class="link" :to="hasToken ? '/login' : '/account/profile'">取消</NuxtLink>
    </template>
    <template v-else-if="result">
      <a v-if="result.path === '/login'" class="primary" :href="'/login' + continuation">返回登录</a>
      <NuxtLink v-else class="primary" :to="result.path" replace>{{
        result.path === '/account/mfa' ? '返回双重验证' : '返回账号中心'
      }}</NuxtLink>
    </template>
    <template v-else-if="!c || complete">
      <p class="hint" role="status" v-if="!error"><LoaderCircle class="spin" :size="17" /> 正在连接…</p>
      <NuxtLink v-else-if="kind === 'emailMfa'" class="link" to="/account/mfa">返回双重验证</NuxtLink>
      <NuxtLink v-else class="link" to="/">返回账号中心</NuxtLink>
    </template>
    <form
      v-else-if="stage === 'ak-stage-autosubmit' && redirectUrl"
      ref="autoForm"
      method="post"
      :action="redirectUrl"
    >
      <input v-for="(value, key) in c.attrs" :key="key" type="hidden" :name="key" :value="value" />
      <button class="primary">返回应用</button>
    </form>
    <template v-else-if="stage === validateStage">
      <AuthenticatorStep
        :challenge="c"
        :busy="busy"
        :notify="notifyDevice"
        @answer="submitLogin"
        @problem="error = $event"
      />
      <RememberSession v-if="showRemember" v-model="remember" :disabled="busy" />
    </template>
    <SetupDevice
      v-else-if="
        [
          'ak-stage-authenticator-totp',
          'ak-stage-authenticator-static',
          'ak-stage-authenticator-webauthn'
        ].includes(stage) ||
        (stage === 'ak-stage-authenticator-email' && c.email_required === false)
      "
      :key="step"
      :challenge="c"
      :busy="busy"
      @answer="submit"
      @problem="error = $event"
    />
    <template v-else-if="kind === 'emailMfa' && stage === 'ak-stage-authenticator-email'">
      <p class="muted">请先在个人资料中验证账号邮箱，再设置邮箱验证码。</p>
      <NuxtLink class="primary" to="/account/email">验证邮箱</NuxtLink>
    </template>
    <template v-else-if="stage === 'ak-stage-email'">
      <p class="muted">
        {{
          recovery
            ? '如果账号存在且可通过邮件找回，你将收到重设密码的链接。'
            : '打开邮件中的验证链接，完成账号激活。若未收到，请检查垃圾邮件。'
        }}
      </p>
      <button type="button" class="secondary" :disabled="busy || retryAfter > 0" @click="submit({})">
        {{ retryAfter > 0 ? retryAfter + ' 秒后可重新发送' : '重新发送邮件' }}
      </button>
    </template>
    <template v-else-if="stage === 'ak-stage-session-end'">
      <p class="muted">
        已退出 {{ c.application_name || '当前应用' }}。你可以继续使用其他应用，或退出账号。
      </p>
      <a v-if="launchUrl" class="secondary" :href="launchUrl">返回应用</a>
      <NuxtLink to="/account/applications" class="primary">我的应用</NuxtLink>
      <NuxtLink to="/logout" class="link">退出 Hyperion 11</NuxtLink>
    </template>
    <template v-else-if="stage === 'ak-stage-access-denied' || stage === 'ak-stage-flow-error'">
      <p class="muted">
        {{
          (stage === 'ak-stage-access-denied' && c.error_message) ||
          '此操作暂时无法完成，请检查登录状态或返回重试。'
        }}
      </p>
      <code v-if="c.request_id">请求编号 {{ c.request_id }}</code>
      <NuxtLink class="secondary" to="/">返回首页</NuxtLink>
    </template>
    <template v-else-if="stage === 'ak-stage-user-login'">
      <p v-if="choosingSession" class="hint" role="status">
        <LoaderCircle class="spin" :size="17" /> 正在登录…
      </p>
      <template v-else>
        <p class="muted">记住会话后可保持登录 30 天，请仅在个人设备上使用。</p>
        <button class="primary" :disabled="busy" @click="submit({ remember_me: true })">记住会话</button>
        <button class="secondary" :disabled="busy" @click="submit({ remember_me: false })">
          仅本次登录
        </button>
      </template>
    </template>
    <template v-else-if="stage === 'ak-stage-captcha'">
      <CaptchaStage
        v-if="captchaAttempts < 3"
        :key="step + '-' + captchaKey"
        :challenge="c"
        @token="verifyCaptcha"
      />
      <button v-else class="secondary" @click="restartCaptcha">重新进行安全验证</button>
    </template>
    <form
      v-else-if="
        ['ak-stage-identification', 'ak-stage-password', 'ak-stage-prompt', 'ak-stage-consent'].includes(
          stage
        )
      "
      ref="form"
      :key="step"
      class="stack"
      method="post"
      @submit.prevent="answer"
    >
      <template v-if="stage === 'ak-stage-identification'">
        <div class="field">
          <label for="identity">{{ uidLabel(c) }}</label>
          <input
            v-model="field"
            id="identity"
            name="uid_field"
            :type="isEmailOnly ? 'email' : 'text'"
            :autocomplete="autofill ? 'username webauthn' : 'username'"
            :placeholder="isEmailOnly ? 'name@example.com' : '请输入' + uidLabel(c)"
            required
            autocapitalize="none"
            spellcheck="false"
          />
        </div>
        <CaptchaStage
          v-if="c.captcha_stage"
          :challenge="c.captcha_stage"
          @token="captchaToken = $event"
        />
      </template>
      <div
        v-if="
          stage === 'ak-stage-password' || (stage === 'ak-stage-identification' && c.password_fields)
        "
        class="field"
      >
        <label for="password">密码</label>
        <PasswordField
          v-model="password"
          id="password"
          name="password"
          :allow="c.allow_show_password !== false"
          :autocomplete="autofill ? 'current-password webauthn' : 'current-password'"
          required
        />
      </div>
      <RememberSession v-if="showRemember" v-model="remember" :disabled="busy" />
      <PromptFields
        v-if="stage === 'ak-stage-prompt'"
        ref="prompt"
        :challenge="c"
        @processing="processing = $event"
      />
      <template v-if="stage === 'ak-stage-consent'">
        <p>
          {{
            c.header_text ||
            c.flow_info?.title ||
            (emailConsent ? '请确认这是你本人使用的邮箱。' : '应用请求访问你的账号')
          }}
        </p>
        <ul v-if="permissions.length" class="consent-list">
          <li v-for="p in permissions" :key="p.id">{{ p.name }}</li>
        </ul>
      </template>
      <button
        class="primary"
        type="submit"
        :disabled="busy || processing || !!(c.captcha_stage && !captchaToken)"
      >
        <LoaderCircle v-if="busy" class="spin" :size="18" /> {{ busy ? '请稍候…' : buttonText }}
        <ArrowRight v-if="!busy && stage === 'ak-stage-identification'" :size="18" />
      </button>
      <button
        type="button"
        v-if="stage === 'ak-stage-consent'"
        class="secondary"
        :disabled="busy"
        @click="cancelConsent"
      >
        {{ emailConsent ? '取消验证' : '取消授权' }}
      </button>
    </form>
    <template v-else>
      <p class="muted">这个步骤需要在原版界面中完成，当前进度会保留。</p>
      <a class="primary" :href="native">继续验证</a>
    </template>

    <template v-if="login && stage === 'ak-stage-identification'">
      <a
        v-if="c.passwordless_url && passkeyHref"
        :href="passkeyHref"
        class="secondary"
        @click.exact="openPasskey"
        ><Fingerprint :size="18" /> 使用通行密钥</a
      >
      <template v-if="providers.length">
        <div class="separator">其他登录方式</div>
        <div class="providers">
          <button
            type="button"
            class="secondary provider"
            v-for="source in providers"
            :key="source.slug"
            :disabled="busy"
            @click="startSource(source)"
          >
            <img
              v-if="source.icon"
              :src="source.icon"
              referrerpolicy="no-referrer"
              alt=""
              width="19"
              height="19"
              @error="$event.target.hidden = true"
            />
            {{ source.name }}
          </button>
        </div>
      </template>
      <div class="between small">
        <a class="link" :href="'/register' + continuation">创建账号</a>
        <a class="link" :href="'/recover' + continuation">忘记密码？</a>
      </div>
    </template>
    <a v-else-if="login && stage === 'ak-stage-password'" class="link" :href="'/recover' + continuation"
      >忘记密码？</a
    >
    <a
      v-else-if="
        started &&
        !interrupted &&
        !complete &&
        (!resume || kind === 'emailMfa') &&
        kind !== 'logout' &&
        !['ak-stage-access-denied', 'ak-stage-flow-error'].includes(stage)
      "
      :href="back"
      class="link inline small"
      ><ArrowLeft :size="15" />
      {{
        back === '/account/mfa'
          ? '返回双重验证'
          : setup
            ? '返回账号中心'
            : recovery
              ? '其他找回方式'
              : '返回登录'
      }}</a
    >
    <NuxtLink
      v-if="kind === 'passkey' && !complete && !result"
      class="link"
      :to="'/login' + continuation"
    >
      使用密码登录
    </NuxtLink>
    <a
      v-if="(error && !complete) || stage === 'ak-stage-captcha' || c?.captcha_stage"
      class="link small"
      :href="native"
      >使用原版界面</a
    >
  </div>
</template>
