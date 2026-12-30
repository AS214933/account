<script setup>
import { Fingerprint, Smartphone, KeyRound, ShieldCheck, ChevronRight, Mail } from '@lucide/vue'
definePageMeta({ middleware: 'auth', layout: 'account' })
const options = [
  ['passkey', '添加通行密钥', Fingerprint],
  ['totp', '设置验证器', Smartphone],
  ['codes', '生成恢复码', KeyRound]
]
const auth = useAuthStore()
const ak = useAuthentik()
const emailSetup = ref('')
onMounted(async () => {
  if (!auth.user?.email) return
  // Only advertise a configuration flow actually offered by this instance.
  // Never prefetch it: starting a setup stage can send a one-time code.
  try {
    const settings = await ak('/stages/all/user_settings/')
    const stage = settings.find(
      (s) =>
        s.component === 'ak-user-settings-authenticator-email' &&
        /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s.object_uid) &&
        s.configure_url === '/flows/-/configure/' + s.object_uid + '/'
    )
    emailSetup.value = stage?.configure_url || ''
  } catch {
    // Existing authenticators remain manageable without optional setup metadata.
  }
})
const { rows, busy, error, notice, load, pending, remove } = useCollection(async (ak) =>
  (await listAll(ak, '/authenticators/all/')).map((device) => ({
    id: device.pk,
    kind: deviceType(device),
    name: device.name || device.verbose_name,
    lastUsed: device.last_used,
    confirmed: device.confirmed
  }))
)
function revoke() {
  return remove(
    (d) =>
      ['webauthn', 'totp', 'static', 'email', 'duo'].includes(d.kind) && /^\d+$/.test(String(d.id))
        ? '/authenticators/' + d.kind + '/' + d.id + '/'
        : null,
    '已移除验证方式。'
  )
}
</script>
<template>
  <div class="stack section-gap">
    <section>
      <p class="muted">登录时多一步确认，保护你的账号。</p>
      <ListStatus
        :busy="busy"
        :error="error"
        :notice="notice"
        :empty="!rows.length"
        label="尚未绑定验证方式"
        @retry="load"
      />
      <div v-for="d in rows" :key="d.kind + '-' + d.id" class="row">
        <ShieldCheck />
        <div class="grow">
          <strong>{{ d.name || deviceNames[d.kind] }}</strong>
          <p class="hint">
            {{ deviceNames[d.kind] || '验证设备' }} {{ d.confirmed === false ? '· 未确认' : '' }}
          </p>
          <p class="hint" v-if="d.lastUsed">上次使用 {{ dateTime(d.lastUsed) }}</p>
        </div>
        <NuxtLink v-if="d.kind === 'sms'" class="link" to="/account/phone/unlink">解绑手机</NuxtLink>
        <button
          v-else-if="d.kind"
          type="button"
          class="link destructive"
          :disabled="busy"
          @click="pending = d"
        >
          移除
        </button>
      </div>
    </section>
    <section>
      <h2>添加验证方式</h2>
      <a
        v-if="emailSetup && !busy && !error && !rows.some((d) => d.kind === 'email')"
        :href="emailSetup"
        class="row interactive"
      >
        <Mail /><span class="grow">设置邮箱验证码</span><ChevronRight />
      </a>
      <NuxtLink
        v-for="[id, label, icon] of options"
        :key="id"
        :to="'/account/mfa/' + id"
        class="row interactive"
      >
        <component :is="icon" /><span class="grow">{{ label }}</span><ChevronRight />
      </NuxtLink>
    </section>
    <ConfirmAction
      v-if="pending"
      title="移除此验证方式？"
      action="确认移除"
      :busy="busy"
      @confirm="revoke"
      @cancel="pending = null"
    >
      {{ pending.name }} 将无法继续用于验证。请确保另有可用的登录方式。
    </ConfirmAction>
  </div>
</template>
