<script setup>
const auth = useAuthStore()
if (!auth.ready) await auth.fetchSession()
if (!auth.error)
  await navigateTo(auth.isAuthenticated ? '/account/profile' : '/login', { replace: true })
</script>
<template>
  <div v-if="auth.error" class="stack">
    <h1>暂时无法连接</h1>
    <p role="alert">{{ auth.error }}</p>
    <a class="primary" href="/">重试</a>
  </div>
  <p v-else role="status">正在打开账号中心…</p>
</template>
