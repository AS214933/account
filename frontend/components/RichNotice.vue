<script setup>
import DOMPurify from 'dompurify'
const props = defineProps({ content: { type: String, default: '' } })
const html = computed(() => {
  const clean = DOMPurify.sanitize(props.content, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: [
      'span',
      'div',
      'p',
      'strong',
      'em',
      'b',
      'i',
      'a',
      'u',
      'ul',
      'ol',
      'li',
      'br',
      'hr',
      'h2',
      'h3',
      'h4',
      'small',
      'code',
      'blockquote'
    ],
    ALLOWED_ATTR: ['lang', 'href', 'title'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false
  })
  for (const a of clean.querySelectorAll('a')) {
    const href = safeLink(a.getAttribute('href'), window.location.origin, true)
    if (!href) a.removeAttribute('href')
    else {
      a.href = href
      a.target = '_blank'
      a.rel = 'noreferrer noopener'
    }
  }
  const el = document.createElement('div')
  el.append(clean)
  return el.innerHTML
})
</script>
<template><div class="rich" v-html="html" /></template>
