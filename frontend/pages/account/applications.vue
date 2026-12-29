<script setup>
import { LayoutGrid, ArrowUpRight, Search } from '@lucide/vue'
definePageMeta({ middleware: 'auth', layout: 'account' })
const { rows, busy, error, load } = useCollection(async (ak) => {
  const apps = await listAll(ak, '/core/applications/')
  return apps
    .filter((app) => !app.meta_hide)
    .map((app) => ({
      name: app.name,
      id: app.pk,
      group: app.group || '我的应用',
      icon: safeImage(app.meta_icon_url || app.meta_icon),
      url: safeLink(app.launch_url, window.location.origin, true),
      description: app.meta_description,
      tab: app.open_in_new_tab
    }))
    .filter((app) => app.url)
})
const search = ref('')
const sections = computed(() => {
  const q = search.value.toLowerCase().trim()
  const groups = new Map()
  for (const app of rows.value) {
    if (![app.name, app.group, app.description].join(' ').toLowerCase().includes(q)) continue
    if (!groups.has(app.group)) groups.set(app.group, [])
    groups.get(app.group).push(app)
  }
  return [...groups]
})
</script>
<template>
  <div class="stack section-gap">
    <div class="search" v-if="rows.length">
      <Search :size="17" /><input
        type="search"
        v-model="search"
        placeholder="搜索应用"
        aria-label="搜索应用"
      />
    </div>
    <ListStatus
      :busy="busy"
      :error="error"
      :empty="!sections.length"
      :label="search ? '没有匹配的应用' : '暂无可用应用'"
      @retry="load"
    />
    <section v-for="[group, apps] of sections" :key="group" class="stack">
      <h2>{{ group }}</h2>
      <div class="app-list">
        <a
          v-for="app in apps"
          :key="app.id"
          :href="app.url"
          :target="app.tab ? '_blank' : undefined"
          rel="noopener noreferrer"
          class="option app-item"
        >
          <img v-if="app.icon" :src="app.icon" width="32" height="32" alt="" @error="app.icon = ''" />
          <LayoutGrid v-else />
          <div class="grow">
            <strong>{{ app.name }}</strong>
            <p v-if="app.description" class="hint">{{ app.description }}</p>
          </div>
          <ArrowUpRight :size="17" />
        </a>
      </div>
    </section>
  </div>
</template>
