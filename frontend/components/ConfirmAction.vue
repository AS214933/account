<script setup>
defineProps({ title: String, action: String, busy: Boolean })
const emit = defineEmits(['confirm', 'cancel'])
const dialog = ref(null)
onMounted(() => dialog.value.showModal())
</script>
<template>
  <dialog
    ref="dialog"
    aria-labelledby="action-heading"
    class="glass modal"
    @cancel.prevent="!busy && emit('cancel')"
  >
    <div class="stack">
      <h2 id="action-heading">{{ title }}</h2>
      <div class="muted"><slot /></div>
      <div class="inline">
        <button type="button" class="secondary" autofocus :disabled="busy" @click="emit('cancel')">
          取消
        </button>
        <button type="button" class="danger" :disabled="busy" @click="emit('confirm')">
          {{ action }}
        </button>
      </div>
    </div>
  </dialog>
</template>
