<script setup>
import { LoaderCircle } from '@lucide/vue'
defineProps({ error: String, busy: Boolean, notice: String, empty: Boolean, label: String })
defineEmits(['retry'])
</script>
<template>
  <div role="status" v-if="busy" class="hint"><LoaderCircle :size="17" class="spin" /> 正在加载…</div>
  <div role="alert" v-else-if="error" class="alert">
    {{ error }} <button class="link" @click="$emit('retry')">重新加载</button>
  </div>
  <template v-else>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="empty" class="empty">{{ label }}</p>
  </template>
</template>
