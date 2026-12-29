<script setup>
import { MonitorSmartphone } from '@lucide/vue'
definePageMeta({ middleware: 'auth', layout: 'account' })
const { rows, busy, error, notice, load, pending, remove } = useCollection(async (ak, user) => {
  const all = await listAll(ak, '/core/authenticated_sessions/', { user__username: user.username })
  return all
    .filter((s) => isOwnRecord(s, user))
    .map(normalizeSession)
    .sort(
      (a, b) =>
        Number(b.current) - Number(a.current) || String(b.lastUsed).localeCompare(String(a.lastUsed))
    )
})
function revoke() {
  return remove(
    (row) =>
      !row.current && /^[\da-f-]+$/i.test(row.id)
        ? '/core/authenticated_sessions/' + row.id + '/'
        : null,
    '该会话已结束。'
  )
}
</script>
<template>
  <div class="stack">
    <p class="muted">查看登录过的设备。如果发现陌生设备，请结束对应会话并修改密码。</p>
    <ListStatus
      :busy="busy"
      :notice="notice"
      :error="error"
      :empty="!rows.length"
      label="暂无会话"
      @retry="load"
    />
    <ul class="list">
      <li v-for="s in rows" :key="s.id" class="row">
        <MonitorSmartphone />
        <div class="grow">
          <strong>{{ s.client }}</strong>
          <p class="hint">{{ [s.ip, s.location].filter(Boolean).join(' · ') }}</p>
          <p class="hint">上次使用 {{ dateTime(s.lastUsed) }}</p>
          <p v-if="s.expires" class="hint">到期时间 {{ dateTime(s.expires) }}</p>
        </div>
        <span class="badge" v-if="s.current">当前设备</span>
        <button class="link destructive" :disabled="busy" v-else @click="pending = s">结束会话</button>
      </li>
    </ul>
    <ConfirmAction
      v-if="pending"
      title="结束此会话？"
      action="确认结束"
      :busy="busy"
      @confirm="revoke"
      @cancel="pending = null"
    >
      {{ pending.client }} 下次访问时需要重新登录。
    </ConfirmAction>
  </div>
</template>
