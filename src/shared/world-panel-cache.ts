/**
 * 人物世界各生活面面板的轻量内存 SWR（Stale-While-Revalidate）缓存。
 *
 * 背景：WorldHub 切换分区 Tab 时会卸载并重新挂载子面板，导致每次切回朋友圈、日记、礼物、衣柜、文化角、家居、通讯录、足迹都短暂白屏并显示「正在读取…」。
 * 设计意图：按 panel + roleId 在渲染进程内存中缓存最近一次通过角色一致性校验的快照；面板重挂载时首帧直接渲染缓存，同时后台静默拉取最新数据并无感更新。
 * 关键约束：
 * 1. 仅限正式生产面板读写，Playground 样张（preview 模式）严禁触发缓存。
 * 2. 严格按 roleId 隔离；切角色或删除/写入变更时须同步更新或失效对应条目，绝不展示跨角色旧数据。
 * 3. 纯内存只读快照缓存，不落盘、不缓存错误态或凭据。
 */

export type WorldPanelCacheKey =
  | 'moments'
  | 'journal'
  | 'keepsakes'
  | 'assets'
  | 'details'
  | 'contacts'

interface CacheEntry<T> {
  roleId: string
  data: T
  updatedAt: number
}

const cache = new Map<string, CacheEntry<unknown>>()
let lastActiveRoleId = ''

function cacheKey(panel: WorldPanelCacheKey, roleId: string): string {
  return `${panel}::${roleId}`
}

export function readWorldPanelCache<T>(panel: WorldPanelCacheKey, roleId?: string): T | null {
  const resolvedRoleId = roleId?.trim() || lastActiveRoleId
  if (!resolvedRoleId) return null
  const entry = cache.get(cacheKey(panel, resolvedRoleId))
  if (!entry || entry.roleId !== resolvedRoleId) return null
  return entry.data as T
}

export function writeWorldPanelCache<T>(panel: WorldPanelCacheKey, roleId: string, data: T): void {
  const normalizedRoleId = roleId.trim()
  if (!normalizedRoleId) return
  lastActiveRoleId = normalizedRoleId
  cache.set(cacheKey(panel, normalizedRoleId), {
    roleId: normalizedRoleId,
    data,
    updatedAt: Date.now(),
  })
}

export function invalidateWorldPanelCache(panel?: WorldPanelCacheKey, roleId?: string): void {
  if (!panel && !roleId) {
    cache.clear()
    lastActiveRoleId = ''
    return
  }
  const normalizedRoleId = roleId?.trim()
  for (const [key, entry] of cache.entries()) {
    const matchPanel = !panel || key.startsWith(`${panel}::`)
    const matchRole = !normalizedRoleId || entry.roleId === normalizedRoleId
    if (matchPanel && matchRole) {
      cache.delete(key)
    }
  }
}

export function clearWorldPanelCache(): void {
  cache.clear()
  lastActiveRoleId = ''
}
