<script setup>
import { startRegistration } from '@simplewebauthn/browser'
import { KeyRound } from '@lucide/vue'
const props = defineProps({ challenge: { type: Object, required: true }, busy: Boolean })
const emit = defineEmits(['answer', 'problem'])
const c = props.challenge
const code = ref('')
const confirmed = ref(false)
const working = ref(false)
const qr = ref('')
const secret = computed(() => {
  try {
    return new URL(c.config_url).searchParams.get('secret')
  } catch {
    return ''
  }
})
onMounted(async () => {
  if (c.component === 'ak-stage-authenticator-totp' && c.config_url) {
    qr.value = await import('qrcode')
      .then(({ default: QRCode }) => QRCode.toDataURL(c.config_url, { width: 220, margin: 2 }))
      .catch(() => '')
  }
})
async function answer() {
  if (props.busy || working.value) return
  if (c.component === 'ak-stage-authenticator-webauthn') {
    working.value = true
    try {
      const response = await startRegistration({ optionsJSON: c.registration })
      emit('answer', { response })
    } catch {
      emit('problem', '未完成通行密钥注册，请确认设备支持并重试。')
    } finally {
      working.value = false
    }
  } else if (c.component === 'ak-stage-authenticator-static') {
    if (confirmed.value) emit('answer', {})
  } else emit('answer', { code: code.value.trim() })
}
</script>
<template>
  <form class="stack" @submit.prevent="answer">
    <template v-if="c.component === 'ak-stage-authenticator-email'">
      <p class="muted">请查收发往 {{ c.email || '账号邮箱' }} 的验证码，确认后即可用于登录验证。</p>
      <div class="field">
        <label for="email-otp">邮箱验证码</label>
        <input
          id="email-otp"
          name="code"
          required
          v-model="code"
          autocomplete="one-time-code"
          inputmode="numeric"
        />
      </div>
      <button class="primary" :disabled="busy || !code.trim()">验证并绑定</button>
    </template>
    <template v-else-if="c.component === 'ak-stage-authenticator-totp'">
      <p class="muted">使用验证器应用扫描二维码，再输入应用中的动态验证码。</p>
      <img class="qr" alt="验证器设置二维码" v-if="qr" :src="qr" />
      <details v-if="secret">
        <summary>手动输入密钥</summary>
        <code>{{ secret }}</code>
      </details>
      <div class="field">
        <label for="otp">动态验证码</label>
        <input
          name="code"
          id="otp"
          required
          v-model="code"
          autocomplete="one-time-code"
          inputmode="numeric"
        />
      </div>
      <button class="primary" :disabled="busy">验证并保存</button>
    </template>
    <template v-else-if="c.component === 'ak-stage-authenticator-static'">
      <p class="muted">请把这些一次性恢复码保存在安全的地方。不要发给他人。</p>
      <ul class="codes">
        <li v-for="item in c.codes" :key="item"><code>{{ item }}</code></li>
      </ul>
      <label class="check"
        ><input type="checkbox" v-model="confirmed" required /> 我已安全保存恢复码</label
      >
      <button class="primary" :disabled="busy || !confirmed">完成设置</button>
    </template>
    <template v-else>
      <p class="muted">按设备提示解锁屏幕或使用安全密钥。</p>
      <button class="primary" :disabled="busy || working">
        <KeyRound :size="18" /> {{ working ? '等待设备确认…' : '创建通行密钥' }}
      </button>
    </template>
  </form>
</template>
