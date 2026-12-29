<script setup>
import { UserRound } from '@lucide/vue'
const props = defineProps({ user: { type: Object, required: true } })
const failed = ref(false)
const src = computed(() => safeImage(props.user.avatar))
watch(src, () => {
  failed.value = false
})
const initials = computed(() =>
  Array.from(props.user.name || props.user.username || '')
    .slice(0, 2)
    .join('')
    .toUpperCase()
)
</script>
<template>
  <span class="avatar">
    <img
      v-if="src && !failed"
      :src="src"
      referrerpolicy="no-referrer"
      alt="个人头像"
      @error="failed = true"
    />
    <span v-else-if="initials">{{ initials }}</span><UserRound v-else />
  </span>
</template>
