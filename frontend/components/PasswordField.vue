<script setup>
import { Eye, EyeOff } from '@lucide/vue'
defineOptions({ inheritAttrs: false })
const props = defineProps({ allow: { type: Boolean, default: true }, meter: Boolean })
const model = defineModel({ type: String, default: '' })
const visible = ref(false)
const strength = computed(() => passwordStrength(model.value))
</script>
<template>
  <div class="password-wrap">
    <input v-model="model" v-bind="$attrs" :type="visible ? 'text' : 'password'" />
    <button
      v-if="props.allow"
      class="reveal"
      type="button"
      :aria-label="visible ? '隐藏密码' : '显示密码'"
      @click="visible = !visible"
    >
      <component :is="visible ? EyeOff : Eye" :size="18" />
    </button>
  </div>
  <div v-if="meter && model" class="strength" :data-grade="strength.level">
    <progress max="100" :value="strength.percent" aria-label="密码强度" /> {{ strength.label }}
  </div>
</template>
