<script setup>
import { UsersRound } from '@lucide/vue'
definePageMeta({ middleware: 'auth', layout: 'account' })
const auth = useAuthStore()
</script>
<template>
  <div class="stack">
    <p class="muted">查看当前账号所属的用户组。需要更改权限时，请联系管理员。</p>
    <ul v-if="auth.user.groups.length" class="list">
      <li class="row" v-for="group in auth.user.groups" :key="group">
        <UsersRound /> <strong>{{ group }}</strong>
      </li>
    </ul>
    <p class="empty" v-else>尚未加入用户组</p>
  </div>
</template>
