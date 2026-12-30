<script setup>
const remember = defineModel({ type: Boolean, required: true })
defineProps({ disabled: Boolean })
const hintId = useId()
</script>

<template>
  <div class="between wrap remember-session">
    <label class="small">
      <input
        v-model="remember"
        :disabled="disabled"
        :aria-describedby="hintId"
        type="checkbox"
        autocomplete="off"
      />
      记住会话
    </label>
    <span :id="hintId" class="hint">30 天 · 仅限个人设备</span>
  </div>
</template>
