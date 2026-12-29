<script setup>
import { Link2, Plus } from '@lucide/vue'
definePageMeta({ middleware: 'auth', layout: 'account' })
const allowed = useRuntimeConfig().public.loginSources
const { rows, busy, error, load, remove, notice, pending } = useCollection(async (ak, user) => {
  const [connections, settings] = await Promise.all([
    listAll(ak, '/sources/user_connections/all/', { user: user.pk }),
    ak('/sources/all/user_settings/')
  ])
  const result = connections
    .filter((conn) => isOwnRecord(conn, user) && allowed.includes(conn.source_obj?.slug))
    .map((conn) => ({
      name: conn.source_obj.name,
      slug: conn.source_obj.slug,
      id: conn.pk,
      connected: true,
      created: conn.created,
      icon: safeImage(conn.source_obj.icon_url)
    }))
  for (const setting of settings) {
    const dest = providerFor(
      setting.component === 'ak-user-settings-source-telegram' && setting.object_uid === 'telegram'
        ? '/source/telegram/telegram/start/'
        : setting.configure_url,
      allowed
    )
    if (!dest || result.some((row) => row.slug === dest.slug)) continue
    const url = new URL(dest.href)
    url.searchParams.set('next', '/account/connected')
    result.push({
      slug: dest.slug,
      url: url.href,
      name: setting.title,
      icon: safeImage(setting.icon_url)
    })
  }
  return result
})
function disconnect() {
  return remove(
    (row) =>
      row.connected && /^[\w-]+$/.test(String(row.id))
        ? '/sources/user_connections/all/' + row.id + '/'
        : null,
    '已解除关联。'
  )
}
</script>
<template>
  <div class="stack">
    <p class="muted">管理可以用来登录 Hyperion 11 的外部账号。</p>
    <ListStatus
      :busy="busy"
      :error="error"
      :notice="notice"
      :empty="!rows.length"
      label="暂无可以关联的服务"
      @retry="load"
    />
    <ul class="list">
      <li v-for="row in rows" :key="row.slug + row.id" class="row">
        <img
          v-if="row.icon"
          :src="row.icon"
          alt=""
          width="24"
          height="24"
          @error="row.icon = ''"
        /><Link2 v-else />
        <div class="grow">
          <strong>{{ row.name }}</strong>
          <p v-if="row.connected" class="hint">已关联 {{ row.created ? dateTime(row.created) : '' }}</p>
        </div>
        <button
          type="button"
          v-if="row.connected"
          class="link destructive"
          :disabled="busy"
          @click="pending = row"
        >
          解除关联
        </button>
        <a v-else class="secondary" :href="row.url"><Plus :size="16" /> 关联</a>
      </li>
    </ul>
    <ConfirmAction
      v-if="pending"
      title="解除账号关联？"
      action="确认解除"
      :busy="busy"
      @confirm="disconnect"
      @cancel="pending = null"
    >
      解除后将不能使用此 {{ pending.name }} 账号登录。请确认已设置其他登录方式。
    </ConfirmAction>
  </div>
</template>
