<script setup>
const preference = ref('auto')
try {
  preference.value = localStorage.getItem('h11.theme') || 'auto'
} catch {
  /* no storage */
}
const query = window.matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(query.matches)
const dark = computed(
  () => preference.value === 'dark' || (preference.value === 'auto' && systemDark.value)
)
const theme = computed(() => (dark.value ? 'dark' : 'light'))
const onSystemChange = () => {
  systemDark.value = query.matches
}
query.addEventListener('change', onSystemChange)
onBeforeUnmount(() => query.removeEventListener('change', onSystemChange))
function rotateTheme() {
  preference.value = { auto: 'light', light: 'dark', dark: 'auto' }[preference.value] || 'auto'
  try {
    localStorage.setItem('h11.theme', preference.value)
  } catch {
    /* optional */
  }
}
provide('appearance', { dark, theme, preference, rotateTheme })
useHead(() => ({
  titleTemplate: (title) =>
    title && title !== 'Hyperion 11' ? title + ' · Hyperion 11' : 'Hyperion 11',
  htmlAttrs: { 'data-theme': theme.value },
  link: [
    {
      rel: 'icon',
      type: 'image/png',
      key: 'favicon',
      href: '/h11/brand/favicon-' + theme.value + '.png'
    }
  ]
}))
</script>
<template>
  <NuxtRouteAnnouncer />
  <NuxtLayout><NuxtPage :page-key="(route) => route.fullPath" /></NuxtLayout>
</template>
