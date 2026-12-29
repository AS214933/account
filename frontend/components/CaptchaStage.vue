<script setup>
const props = defineProps({ challenge: { type: Object, required: true } })
const emit = defineEmits(['token'])
const container = ref(null)
const failed = ref('')
const ready = ref(false)
let widgetId
let api
let turn = 0
function clear() {
  turn++
  if (widgetId != null) api?.remove(widgetId)
  widgetId = undefined
}
async function render() {
  clear()
  const mine = turn
  failed.value = ''
  ready.value = false
  const adapter = captchaProvider(props.challenge.js_url)
  if (!adapter || !props.challenge.site_key) {
    failed.value = '当前验证方式需要使用原版界面。'
    return
  }
  try {
    api = await loadCaptcha(adapter)
    if (!container.value || mine !== turn) return
    ready.value = true
    widgetId = api.render(container.value, {
      sitekey: props.challenge.site_key,
      theme: 'auto',
      size: 'flexible',
      appearance: props.challenge.interactive === false ? 'interaction-only' : 'always',
      callback: (token) => {
        if (mine === turn) emit('token', token)
      },
      'expired-callback': () => {
        if (mine === turn) {
          emit('token', '')
          api.reset(widgetId)
        }
      },
      'error-callback': () => {
        if (mine === turn) {
          emit('token', '')
          failed.value = '安全验证未完成，请重试。'
        }
      }
    })
  } catch {
    if (mine === turn) failed.value = '无法加载安全验证，请检查网络后重试。'
  }
}
onMounted(render)
onBeforeUnmount(clear)
</script>
<template>
  <div class="stack compact">
    <div ref="container" />
    <p v-if="failed" role="alert" class="error">{{ failed }}</p>
    <button type="button" class="secondary" v-if="failed" @click="render">重新验证</button>
    <p v-else-if="!ready" role="status" class="hint">正在加载安全验证…</p>
  </div>
</template>
