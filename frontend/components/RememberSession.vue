<script setup>
const remember = defineModel({ type: Boolean, required: true })
defineProps({ disabled: Boolean })
</script>

<template>
  <div class="between small">
    <label class="check">
      <input v-model="remember" :disabled="disabled" type="checkbox" autocomplete="off" />
      记住会话
    </label>
    <span class="muted">仅在个人设备上勾选</span>
  </div>
</template>
