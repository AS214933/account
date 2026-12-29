<script setup>
import { CheckCircle2 } from '@lucide/vue'
const auth = useAuthStore()
useHead({ title: '退出登录' })
</script>
<template>
  <div class="stack">
    <template v-if="auth.error || auth.isAuthenticated">
      <h1>尚未确认退出</h1>
      <NuxtLink class="primary" to="/logout">重新退出</NuxtLink>
    </template>
    <template v-else>
      <CheckCircle2 class="accent" :size="36" />
      <h1>已退出登录</h1>
      <p class="muted">此浏览器中的 Hyperion 11 会话已结束。</p>
      <NuxtLink class="primary" to="/login">重新登录</NuxtLink>
    </template>
  </div>
</template>
