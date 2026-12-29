<script setup>
import { Sun, Moon, Monitor } from '@lucide/vue'
const { preference, rotateTheme } = inject('appearance')
const labels = { auto: '跟随系统', light: '浅色', dark: '深色' }
</script>
<template>
  <button
    type="button"
    class="theme-control"
    :aria-label="'切换主题，当前为' + labels[preference]"
    :title="'切换主题，当前为' + labels[preference]"
    @click="rotateTheme"
  >
    <component :is="preference === 'auto' ? Monitor : preference === 'dark' ? Moon : Sun" :size="17" />
    <span>{{ labels[preference] }}</span>
  </button>
</template>
