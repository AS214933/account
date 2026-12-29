<script setup>
definePageMeta({ middleware: 'auth', layout: 'account' })
await navigateTo('/account/profile', { replace: true })
</script>
<template><p role="status">正在打开个人资料…</p></template>
