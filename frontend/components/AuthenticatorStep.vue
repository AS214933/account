<script setup>
import { Fingerprint, ShieldCheck, ArrowLeft } from '@lucide/vue'
import { startAuthentication } from '@simplewebauthn/browser'
const props = defineProps({
  challenge: { type: Object, required: true },
  notify: { type: Function, required: true },
  busy: Boolean
})
const emit = defineEmits(['answer', 'problem'])
const devices = computed(() => props.challenge.device_challenges || [])
const device = shallowRef(null)
const code = ref('')
const sentUntil = reactive(new Map())
const now = ref(Date.now())
const key = computed(() => device.value?.device_class + '/' + device.value?.device_uid)
const sent = computed(() => sentUntil.has(key.value))
const cooldown = computed(() =>
  Math.max(0, Math.ceil(((sentUntil.get(key.value) || 0) - now.value) / 1000))
)
const hasSetup = computed(() => Boolean(props.challenge.configuration_stages?.length))
const verifying = ref(false)
const needsMessage = computed(() => ['sms', 'email'].includes(device.value?.device_class))
let timer
onBeforeUnmount(() => clearInterval(timer))
function choose(next) {
  if (props.busy || verifying.value) return
  device.value = next
  code.value = ''
  now.value = Date.now()
  emit('problem', '')
}
watch(
  devices,
  (next) => {
    const old = device.value
    const same = next.find(
      (d) => d.device_class === old?.device_class && d.device_uid === old?.device_uid
    )
    device.value = same || (next.length === 1 && !hasSetup.value ? next[0] : null)
    code.value = ''
  },
  { immediate: true }
)
async function send() {
  if (props.busy || cooldown.value || !device.value) return
  const selected = key.value
  const ok = await props.notify(device.value)
  if (!ok) return
  now.value = Date.now()
  sentUntil.set(selected, now.value + 60000)
  clearInterval(timer)
  timer = setInterval(() => {
    now.value = Date.now()
    if (now.value >= sentUntil.get(selected)) clearInterval(timer)
  }, 1000)
}
async function answer() {
  const d = device.value
  if (!d || verifying.value || props.busy) return
  if (d.device_class === 'webauthn') {
    verifying.value = true
    try {
      const webauthn = await startAuthentication({ optionsJSON: d.challenge })
      emit('answer', { webauthn })
    } catch {
      emit('problem', '未完成通行密钥验证。可重试或选择其他方式。')
    } finally {
      verifying.value = false
    }
  } else if (d.device_class === 'duo') emit('answer', { duo: Number(d.device_uid) })
  else if (needsMessage.value && !sent.value) await send()
  else if (code.value.trim()) emit('answer', { code: code.value.trim() })
}
</script>
<template>
  <form class="stack" @submit.prevent="answer">
    <template v-if="!device">
      <p class="muted">请选择验证方式。</p>
      <button
        type="button"
        v-for="d in devices"
        :key="d.device_class + d.device_uid"
        class="option"
        :disabled="busy"
        @click="choose(d)"
      >
        <ShieldCheck :size="19" /> {{ deviceNames[d.device_class] || d.device_class }}
        {{ d.challenge?.email }}
      </button>
      <button
        v-for="stage in challenge.configuration_stages"
        :key="stage.pk"
        class="option"
        type="button"
        :disabled="busy"
        @click="emit('answer', { selected_stage: stage.pk })"
      >
        设置 {{ stage.name }}
      </button>
      <p class="error" v-if="!devices.length && !challenge.configuration_stages?.length">
        没有可用的验证方式。
      </p>
    </template>
    <template v-else>
      <template v-if="device.device_class === 'webauthn'">
        <p class="muted">使用此设备保存的通行密钥，或连接你的安全密钥。</p>
        <button class="primary" :disabled="busy || verifying">
          <Fingerprint :size="19" /> {{ verifying ? '等待设备确认…' : '验证通行密钥' }}
        </button>
      </template>
      <button class="primary" v-else-if="device.device_class === 'duo'" :disabled="busy">
        发送 Duo 推送
      </button>
      <template v-else>
        <p class="muted" v-if="needsMessage">
          {{
            sent
              ? '请查收验证码。'
              : '将向已验证的' + (device.device_class === 'sms' ? '手机号' : '邮箱') + '发送验证码。'
          }}
          {{ device.challenge?.email }}
        </p>
        <button v-if="needsMessage && !sent" class="primary" :disabled="busy || cooldown > 0">
          发送验证码 {{ cooldown ? cooldown + ' 秒' : '' }}
        </button>
        <template v-else>
          <div class="field">
            <label for="otp">{{
              device.device_class === 'static' ? '恢复码' : deviceNames[device.device_class] || '验证码'
            }}</label>
            <input
              id="otp"
              name="code"
              v-model="code"
              required
              autocomplete="one-time-code"
              :inputmode="device.device_class === 'static' ? 'text' : 'numeric'"
            />
          </div>
          <button class="primary" :disabled="busy || !code.trim()">验证</button>
          <button
            v-if="needsMessage"
            class="link"
            type="button"
            :disabled="busy || cooldown > 0"
            @click="send"
          >
            {{ cooldown ? cooldown + ' 秒后重新发送' : '重新发送验证码' }}
          </button>
        </template>
      </template>
      <button
        v-if="devices.length > 1 || hasSetup"
        class="link inline"
        type="button"
        :disabled="busy || verifying"
        @click="choose(null)"
      >
        <ArrowLeft :size="16" /> 换一种方式
      </button>
    </template>
  </form>
</template>
