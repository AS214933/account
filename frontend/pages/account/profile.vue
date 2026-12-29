<script setup>
import {
  PencilLine,
  Mail,
  Smartphone,
  LockKeyhole,
  ShieldCheck,
  ChevronRight,
  UserRound
} from '@lucide/vue'
definePageMeta({ middleware: 'auth', layout: 'account' })
const auth = useAuthStore()
const user = computed(() => auth.user)
</script>
<template>
  <div class="stack section-gap">
    <div class="identity">
      <ProfilePicture :user="user" />
      <div class="grow">
        <h2>{{ user.name }}</h2>
        <p class="muted">@{{ user.username }}</p>
      </div>
      <NuxtLink class="secondary" to="/account/avatar"
        ><PencilLine :size="16" /> 编辑资料和照片</NuxtLink
      >
    </div>
    <section>
      <h2>账号信息</h2>
      <div class="row">
        <UserRound />
        <div class="grow"><span class="hint">用户名</span><strong>{{ user.username }}</strong></div>
      </div>
      <div class="row">
        <Mail />
        <div class="grow">
          <span class="hint">邮箱</span><strong>{{ user.email || '未绑定' }}</strong>
        </div>
        <NuxtLink class="link" to="/account/email">更换邮箱</NuxtLink>
      </div>
      <div class="row">
        <Smartphone />
        <div class="grow">
          <strong>手机号</strong>
          <p class="hint">用于短信找回密码</p>
        </div>
        <div class="inline wrap">
          <NuxtLink class="link" to="/account/phone">绑定或更换</NuxtLink>
          <NuxtLink class="link" to="/account/phone/unlink">解绑</NuxtLink>
        </div>
      </div>
    </section>
    <section>
      <h2>登录与安全</h2>
      <NuxtLink class="row interactive" to="/account/password">
        <LockKeyhole />
        <div class="grow">修改密码</div>
        <ChevronRight />
      </NuxtLink>
      <NuxtLink class="row interactive" to="/account/mfa">
        <ShieldCheck />
        <div class="grow">通行密钥与双重验证</div>
        <ChevronRight />
      </NuxtLink>
    </section>
  </div>
</template>
