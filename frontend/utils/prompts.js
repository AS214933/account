export const presentational = ['static', 'separator', 'alert_info', 'alert_warning', 'alert_danger']
export function safeKey(key) {
  return (
    typeof key === 'string' &&
    /^[\w.-]+$/.test(key) &&
    !['__proto__', 'prototype', 'constructor', 'component'].includes(key)
  )
}
export function promptValues(fields) {
  const values = Object.create(null)
  for (const field of fields) {
    if (!safeKey(field.field_key) || presentational.includes(field.type)) continue
    const start = field.initial_value ?? ''
    values[field.field_key] =
      field.type === 'checkbox'
        ? !field.required && ['true', '1', 'on', 'yes'].includes(String(start).toLowerCase())
        : ['file', 'password'].includes(field.type)
          ? ''
          : start
  }
  return values
}

export function promptBody(fields, values) {
  const payload = Object.create(null)
  for (const f of fields) {
    const key = f.field_key
    if (!safeKey(key) || presentational.includes(f.type)) continue
    if (f.type === 'file' && !values[key]) continue
    if (f.type === 'checkbox') payload[key] = Boolean(values[key])
    else if (f.type.endsWith('_read_only')) payload[key] = f.initial_value ?? ''
    else payload[key] = values[key] ?? ''
  }
  return payload
}

export function promptErrors(fields, values) {
  const errors = {}
  for (const f of fields) {
    const key = f.field_key
    if (!safeKey(key) || presentational.includes(f.type)) continue
    if ((f.required || key === 'h11_remove_phone') && f.type === 'checkbox' && !values[key])
      errors[key] = '请先确认此项。'
    else if (f.required && !String(values[key] ?? '').trim()) errors[key] = '请填写此项。'
    else if (
      f.type === 'radio-button-group' &&
      f.required &&
      !f.choices?.some((c) => c.value === values[key])
    )
      errors[key] = '请选择一项。'
  }
  if ('password_repeat' in values && values.password !== values.password_repeat)
    errors.password_repeat = '两次输入的密码不一致。'
  if (values.h11_picture && values.h11_remove)
    errors.h11_remove = '请在上传照片和恢复默认头像中选择一种。'
  return errors
}

export function imageProblem(file) {
  if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    return '请选择 PNG、JPEG 或 WebP 图片。'
  if (!file.size || file.size > 10 * 1024 * 1024) return '图片不能为空，且不能超过 10 MiB。'
  return ''
}

// Local crop and re-encode strips metadata. The existing h11_picture policy remains authoritative.
export async function preparePhoto(file) {
  const problem = imageProblem(file)
  if (problem) throw new Error(problem)
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const crop = Math.min(img.width, img.height)
    if (!crop || img.width * img.height > 64000000) throw new Error('图片分辨率过高，请先缩小。')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = Math.min(1024, crop)
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(
      img,
      (img.width - crop) / 2,
      (img.height - crop) / 2,
      crop,
      crop,
      0,
      0,
      canvas.width,
      canvas.height
    )
    return canvas.toDataURL('image/webp', 0.92)
  } finally {
    img.close()
  }
}
