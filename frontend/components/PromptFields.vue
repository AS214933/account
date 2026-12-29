<script setup>
import { ImageUp, X } from '@lucide/vue'
const props = defineProps({ challenge: { type: Object, required: true } })
const emit = defineEmits(['processing'])
const fields = computed(() => [...props.challenge.fields].sort((a, b) => a.order - b.order))
const model = reactive(promptValues(fields.value))
const errors = ref({})
const auth = useAuthStore()
const photoBusy = ref(false)
let previewRequest = 0
const fileError = ref('')
const firstPassword = fields.value.find((f) => f.type === 'password')?.field_key
const readOnly = (f) => f.type.endsWith('_read_only')
const fieldId = (f) => 'prompt-' + f.field_key
function type(f) {
  if (f.field_key === 'h11_phone') return 'tel'
  return (
    { number: 'number', date: 'date', 'date-time': 'datetime-local', email: 'email' }[f.type] || 'text'
  )
}
function autocomplete(f) {
  if (f.field_key.endsWith('_code')) return 'one-time-code'
  return (
    { email: 'email', username: 'username', tel: 'tel', password: 'new-password' }[f.type] ||
    (f.field_key === 'name' ? 'nickname' : 'off')
  )
}
async function upload(event, key) {
  const input = event.target
  const file = input.files?.[0]
  if (!file) return
  const request = ++previewRequest
  fileError.value = ''
  emit('processing', true)
  photoBusy.value = true
  model[key] = ''
  input.value = ''
  try {
    const data = await preparePhoto(file)
    if (request !== previewRequest) return
    model[key] = data
    if (key === 'h11_picture') model.h11_remove = false
  } catch (e) {
    if (request === previewRequest)
      fileError.value = e instanceof DOMException ? '无法读取这张图片，请换一张。' : e.message
  } finally {
    if (request === previewRequest) {
      photoBusy.value = false
      emit('processing', false)
    }
  }
}
onBeforeUnmount(() => {
  previewRequest++
})
function collect() {
  errors.value = promptErrors(fields.value, model)
  if (Object.keys(errors.value).length || photoBusy.value || fileError.value) return null
  return promptBody(fields.value, model)
}
defineExpose({ collect })
</script>
<template>
  <template v-for="f in fields" :key="f.field_key">
    <hr v-if="f.type === 'separator'" />
    <RichNotice
      v-else-if="presentational.includes(f.type)"
      :content="f.initial_value || f.label"
      :class="['notice', f.type]"
    />
    <template v-else-if="f.type === 'hidden'" />
    <div v-else-if="safeKey(f.field_key)" class="field" @input="delete errors[f.field_key]">
      <label v-if="f.type === 'checkbox'" class="check">
        <input
          type="checkbox"
          v-model="model[f.field_key]"
          :name="f.field_key"
          :required="f.required || f.field_key === 'h11_remove_phone'"
          @change="f.field_key === 'h11_remove' && model.h11_remove && (model.h11_picture = '')"
        />
        <span>{{ f.label }}</span>
      </label>
      <fieldset v-else-if="f.type === 'radio-button-group'" class="radio-group">
        <legend>{{ f.label }}</legend>
        <label class="check option" v-for="option in f.choices" :key="option.value">
          <input
            type="radio"
            v-model="model[f.field_key]"
            :name="f.field_key"
            :value="option.value"
            :required="f.required"
          />
          <span>{{ option.label }}</span>
        </label>
      </fieldset>
      <template v-else>
        <label :for="fieldId(f)">{{ f.label || f.field_key }}</label>
        <div v-if="f.type === 'file'" class="stack compact">
          <div class="photo-input">
            <img v-if="model[f.field_key]" :src="model[f.field_key]" class="avatar" alt="照片预览" />
            <ProfilePicture v-else-if="auth.user" :user="auth.user" />
            <label class="secondary file-label" :for="fieldId(f)">
              <ImageUp :size="17" /> {{ photoBusy ? '正在处理…' : '选择照片' }}
              <input
                :id="fieldId(f)"
                :name="f.field_key"
                type="file"
                class="sr-only"
                :disabled="photoBusy"
                accept="image/png,image/jpeg,image/webp"
                @change="upload($event, f.field_key)"
              />
            </label>
            <button
              class="icon-button"
              v-if="model[f.field_key] || fileError"
              type="button"
              aria-label="取消选择"
              @click="
                model[f.field_key] = '';
                fileError = ''
              "
            >
              <X :size="18" />
            </button>
          </div>
          <span class="hint">PNG、JPEG 或 WebP，最大 10 MiB。照片将居中裁为正方形。</span>
          <span v-if="fileError" class="error" role="alert">{{ fileError }}</span>
        </div>
        <PasswordField
          v-else-if="f.type === 'password'"
          v-model="model[f.field_key]"
          :id="fieldId(f)"
          :name="f.field_key"
          :required="f.required"
          :meter="f.field_key === firstPassword"
          autocomplete="new-password"
        />
        <textarea
          v-else-if="f.type.startsWith('text_area')"
          v-model="model[f.field_key]"
          :id="fieldId(f)"
          :name="f.field_key"
          :required="f.required"
          :readonly="readOnly(f)"
          :placeholder="f.placeholder"
        />
        <select
          v-else-if="f.type === 'dropdown'"
          v-model="model[f.field_key]"
          :id="fieldId(f)"
          :name="f.field_key"
          :required="f.required"
        >
          <option disabled value="">请选择</option>
          <option v-for="opt in f.choices" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </select>
        <input
          v-else
          v-model="model[f.field_key]"
          :id="fieldId(f)"
          :type="type(f)"
          :name="f.field_key"
          :autocomplete="autocomplete(f)"
          :placeholder="f.placeholder"
          :readonly="readOnly(f)"
          :required="f.required"
          :inputmode="f.field_key === 'h11_phone_code' ? 'numeric' : undefined"
          :aria-invalid="!!errors[f.field_key]"
        />
      </template>
      <RichNotice v-if="f.sub_text" :content="f.sub_text" class="hint" />
      <p v-if="errors[f.field_key]" class="error" role="alert">{{ errors[f.field_key] }}</p>
    </div>
  </template>
</template>
