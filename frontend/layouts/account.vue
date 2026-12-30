<script setup>
import {
  UserRound,
  UsersRound,
  ShieldCheck,
  MonitorSmartphone,
  LayoutGrid,
  Link2,
  LogOut,
  ArrowUpRight
} from '@lucide/vue'
const auth = useAuthStore()
const sessionNotice = useState('session-notice', () => '')
onBeforeUnmount(() => {
  sessionNotice.value = ''
})
const route = useRoute()
const items = [
  ['profile', '个人资料', UserRound],
  ['mfa', '双重验证', ShieldCheck],
  ['sessions', '登录会话', MonitorSmartphone],
  ['applications', '应用', LayoutGrid],
  ['connected', '关联服务', Link2],
  ['groups', '用户组', UsersRound]
]
const current = computed(
  () => items.find(([id]) => route.path.startsWith('/account/' + id))?.[1] || '账号中心'
)
useHead(() => ({ title: current.value }))
</script>
<template>
  <div class="sky hub">
    <header class="mast">
      <BrandMark />
      <div class="inline">
        <ThemeControl />
        <NuxtLink to="/logout" class="theme-control"><LogOut :size="16" />退出登录</NuxtLink>
      </div>
    </header>
    <main v-if="auth.user" class="account-grid">
      <aside class="glass sidebar">
        <div class="profile-chip">
          <ProfilePicture :user="auth.user" />
          <div>
            <strong>{{ auth.user.name }}</strong>
            <p class="hint">@{{ auth.user.username }}</p>
          </div>
        </div>
        <nav aria-label="账号中心">
          <NuxtLink
            v-for="[id, label, icon] of items"
            :key="id"
            :to="'/account/' + id"
            class="nav-item"
            :class="{ selected: current === label }"
            :aria-current="current === label ? 'page' : undefined"
          >
            <component :is="icon" :size="18" /> {{ label }}
          </NuxtLink>
        </nav>
        <a v-if="auth.user.isSuperuser" href="/if/admin/" class="nav-item admin"
          >管理后台 <ArrowUpRight :size="16"
        /></a>
      </aside>
      <section class="glass account-main">
        <h1>{{ current }}</h1>
        <p v-if="sessionNotice" class="notice" role="status">{{ sessionNotice }}</p>
        <slot />
      </section>
    </main>
    <main v-else class="centered">
      <section class="glass auth-card stack">
        <h1>暂时无法读取账号</h1>
        <p role="alert">{{ auth.error }}</p>
        <a href="/" class="primary">重新连接</a>
      </section>
    </main>
    <footer class="guest-foot"><span>Hyperion 11</span><a href="/if/user/">原版界面</a></footer>
  </div>
</template>
