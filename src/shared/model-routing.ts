import type { ModelConnectionProfile, ModelRouteProfile, ModelRoutePurpose } from './types'
import { enabledConnectionModelIds } from './llm-model-fetch'

export interface ChatModelOption {
  connectionId: string
  connectionName: string
  model: string
}

export interface ChatModelMenuGroups {
  primaryModels: ChatModelOption[]
  otherModels: ChatModelOption[]
  activePrimary: ChatModelOption | null
}

export const MODEL_ROUTE_PURPOSES: Array<{ id: ModelRoutePurpose; label: string; description: string }> = [
  { id: 'primary', label: '主对话', description: '聊天、图片理解和主要 Agent 任务。' },
  { id: 'auxiliary', label: '辅助任务', description: '标题、压缩、画像和生活脚本等轻量任务。' },
  { id: 'image', label: '生图', description: '生成新图片；使用首个启用的模型，不自动重试。' },
]

/**
 * 正式测试目标与主进程装配必须选中同一用途，不能各自实现一套筛选。
 * 这里只解析传入快照并过滤，不读取存储或解密；Renderer 传脱敏连接，主进程传真实连接。
 * 顺序、启用状态、模型清单与独立身份必须保留，不能因缺 Key 借用其他连接。
 */
export function resolveRoutedConfigs(connectionsRaw: string, routesRaw: string, purpose: ModelRoutePurpose): ModelConnectionProfile[] {
  let connections: ModelConnectionProfile[]
  let routes: ModelRouteProfile[]
  try { connections = JSON.parse(connectionsRaw); routes = JSON.parse(routesRaw) } catch { return [] }
  if (!Array.isArray(connections) || !Array.isArray(routes)) return []
  const result: ModelConnectionProfile[] = []
  const seen = new Set<string>()
  for (const item of routes) {
    if (item.purpose !== purpose || !item.enabled || !item.model.trim()) continue
    const connection = connections.find((candidate) => candidate.id === item.connectionId && candidate.enabled && candidate.baseUrl.trim())
    if (!connection) continue
    const models = Array.isArray(connection.models) ? connection.models : []
    if (models.length && !models.some((model) => model.id === item.model.trim() && model.enabled !== false)) continue
    const key = JSON.stringify([connection.id, item.model.trim()])
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ ...connection, model: item.model.trim() })
  }
  return result
}

function parseArray<T>(raw: string): T[] {
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * 背景：Chat 输入框模型下拉与设置页「主对话」路由需严格对齐，同时保留“其他可用模型”兜底入口。
 * 设计意图：主列表直接复用 `resolveRoutedConfigs(..., 'primary')` 的真实顺序与可用性；其余模型归入 secondary 列表，并剔除仅分配给生图（image）的专用模型。
 * 关键约束：仅负责纯快照分组，不读取存储；唯一键使用 `JSON.stringify([connectionId, model])` 防同名前缀冲突。
 */
export function resolveChatModelMenuGroups(connectionsRaw: string, routesRaw: string): ChatModelMenuGroups {
  const primaryConfigs = resolveRoutedConfigs(connectionsRaw, routesRaw, 'primary')
  const primaryModels: ChatModelOption[] = primaryConfigs.map((conn) => ({
    connectionId: conn.id,
    connectionName: conn.name || conn.id,
    model: conn.model,
  }))
  const activePrimary = primaryModels[0] ?? null
  const primaryKeys = new Set(primaryModels.map((item) => JSON.stringify([item.connectionId, item.model])))

  const connections = parseArray<ModelConnectionProfile>(connectionsRaw)
  const routes = parseArray<ModelRouteProfile>(routesRaw)

  const chatOrAuxKeys = new Set<string>()
  const imageKeys = new Set<string>()
  for (const route of routes) {
    const model = route.model?.trim()
    if (!model) continue
    const key = JSON.stringify([route.connectionId, model])
    if (route.purpose === 'image') {
      imageKeys.add(key)
    } else if (route.purpose === 'primary' || route.purpose === 'auxiliary') {
      chatOrAuxKeys.add(key)
    }
  }

  const otherModels: ChatModelOption[] = []
  const seenOther = new Set<string>()
  for (const conn of connections) {
    if (!conn.enabled || !conn.baseUrl?.trim()) continue
    for (const modelId of enabledConnectionModelIds(conn)) {
      const trimmed = modelId.trim()
      if (!trimmed) continue
      const key = JSON.stringify([conn.id, trimmed])
      if (primaryKeys.has(key) || seenOther.has(key)) continue
      if (imageKeys.has(key) && !chatOrAuxKeys.has(key)) continue
      seenOther.add(key)
      otherModels.push({
        connectionId: conn.id,
        connectionName: conn.name || conn.id,
        model: trimmed,
      })
    }
  }

  return { primaryModels, otherModels, activePrimary }
}

/**
 * 背景：点击聊天模型切换项时，主对话内条目仅置顶重排，其他可用模型提拔至主对话第 1 顺位。
 * 设计意图：把目标模型置于 `primary` 首位（启用态），其余原 `primary` 条目与 `auxiliary`/`image` 条目完整保留。
 * 关键约束：同一 `connectionId + model` 只保留一条 `primary` 路由，避免重复排队。
 */
export function promoteChatModelInRoutes(
  routesRaw: string,
  target: { connectionId: string; model: string },
): ModelRouteProfile[] {
  const routes = parseArray<ModelRouteProfile>(routesRaw)
  const trimmedModel = target.model.trim()
  const selectedRoute: ModelRouteProfile = {
    purpose: 'primary',
    connectionId: target.connectionId,
    model: trimmedModel,
    enabled: true,
  }
  const remainingPrimary = routes.filter(
    (route) => route.purpose === 'primary' && !(route.connectionId === target.connectionId && route.model.trim() === trimmedModel),
  )
  const nonPrimary = routes.filter((route) => route.purpose !== 'primary')
  return [selectedRoute, ...remainingPrimary, ...nonPrimary]
}
