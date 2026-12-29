<script setup>
defineProps({ error: Object })
</script>
<template>
  <main class="sky centered">
    <div class="glass auth-card stack">
      <h1>{{ error?.statusCode === 404 ? '找不到这个页面' : '页面暂时无法打开' }}</h1>
      <p>请回到账号中心重试，或使用原版界面。</p>
      <a href="/" class="primary">返回账号中心</a>
      <a class="link" href="/if/user/">原版界面</a>
    </div>
  </main>
</template>
