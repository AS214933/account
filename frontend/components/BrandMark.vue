<script setup>
const { theme } = inject('appearance')
</script>
<template>
  <NuxtLink to="/" aria-label="Hyperion 11 首页" class="wordmark">
    <img :src="'/h11/brand/logo-' + theme + '.png'" alt="Hyperion 11" width="180" height="60" />
  </NuxtLink>
</template>
