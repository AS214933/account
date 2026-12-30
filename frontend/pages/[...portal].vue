<script setup>
import { canonical, flowAt, nativeFlows } from '~~/shared/portal'
const route = useRoute()
const path = canonical(route.path)
const kind = flowAt(path)
if (!kind) throw createError({ statusCode: 404, statusMessage: 'Not found' })
const auth = useAuthStore()
const resume = Object.hasOwn(nativeFlows, path) || !!route.query.flow_token
const isSettings = path.startsWith('/account/')
if (isSettings && !auth.ready) await auth.fetchSession()
if (isSettings && !auth.isAuthenticated && !auth.error) {
  await navigateTo({ path: '/login', query: { returnTo: path } }, { replace: true })
}
const disabled = kind === 'email' && !useRuntimeConfig().public.emailRecovery
const alreadySignedIn =
  auth.isAuthenticated &&
  !resume &&
  ['login', 'passkey', 'register', 'internal', 'sms', 'email'].includes(kind)
</script>
<template>
  <div v-if="disabled" class="stack">
    <h1>邮箱找回暂未开放</h1>
    <NuxtLink to="/recover/sms" class="primary">使用短信找回</NuxtLink>
    <NuxtLink class="link" to="/login">返回登录</NuxtLink>
  </div>
  <div v-else-if="alreadySignedIn" class="stack">
    <h1>你已登录</h1>
    <p class="muted">当前账号为 {{ auth.user?.username }}</p>
    <NuxtLink class="primary" to="/account/profile">进入账号中心</NuxtLink>
    <NuxtLink to="/logout" class="link">退出并切换账号</NuxtLink>
  </div>
  <div v-else-if="isSettings && auth.error" class="stack">
    <p role="alert">{{ auth.error }}</p>
    <a class="link" href="/">重新连接</a>
  </div>
  <FlowExecutor v-else-if="kind" :kind="kind" :resume="resume" />
</template>
