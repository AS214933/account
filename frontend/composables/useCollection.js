// Pagination is driven by numbers, never by following a URL from a response.
export async function listAll(ak, path, params = {}) {
  const records = []
  let page = 1
  for (;;) {
    const body = await ak(path, { params: { ...params, page, page_size: 100 } })
    if (Array.isArray(body)) return body
    if (!Array.isArray(body?.results)) throw new Error('Unexpected collection')
    records.push(...body.results)
    const next = body.pagination?.next
    if (!next) return records
    if (next !== page + 1 || !body.results.length) throw new Error('Invalid pagination')
    page = next
  }
}

export function useCollection(read) {
  const auth = useAuthStore()
  const ak = useAuthentik()
  const rows = ref([])
  const busy = ref(false)
  const error = ref('')
  const pending = ref(null)
  const notice = ref('')
  async function load() {
    if (!auth.user || busy.value) return
    busy.value = true
    error.value = ''
    try {
      rows.value = await read(ak, auth.user)
    } catch (e) {
      error.value = humanError(e)
      rows.value = []
    } finally {
      busy.value = false
    }
  }
  async function remove(endpoint, confirmation) {
    if (busy.value || !pending.value || !rows.value.includes(pending.value)) return
    const row = pending.value
    const path = endpoint(row)
    if (!path) return
    busy.value = true
    error.value = ''
    notice.value = ''
    try {
      await ak(path, { method: 'DELETE' })
      pending.value = null
      notice.value = confirmation
    } catch (e) {
      error.value = humanError(e)
      pending.value = null
      return
    } finally {
      busy.value = false
    }
    await load()
  }
  onMounted(load)
  return { rows, load, remove, busy, error, pending, notice }
}

export function dateTime(raw) {
  if (!raw) return '未知时间'
  const date = new Date(raw)
  if (!Number.isFinite(date.getTime())) return '未知时间'
  return date.toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short', hour12: false })
}
