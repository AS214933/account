<script setup>
import { Smartphone, Mail, ChevronRight, ArrowLeft } from '@lucide/vue'
const enabled = useRuntimeConfig().public.emailRecovery
const continuation = handoff(useNuxtApp().$incomingQuery())
useHead({ title: '找回密码' })
</script>
<template>
  <div class="stack">
    <h1>找回密码</h1>
    <p class="muted">请选择账号已绑定的验证方式。</p>
    <a class="option" :href="'/recover/sms' + continuation"
      ><Smartphone /> 手机短信 <ChevronRight class="push"
    /></a>
    <a v-if="enabled" class="option" :href="'/recover/email' + continuation"
      ><Mail /> 电子邮箱 <ChevronRight class="push"
    /></a>
    <p v-else class="hint"><Mail :size="16" /> 邮箱找回暂未开放</p>
    <a class="link inline" :href="'/login' + continuation"><ArrowLeft :size="16" /> 返回登录</a>
  </div>
</template>
