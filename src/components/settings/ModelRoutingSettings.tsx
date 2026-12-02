import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import { connectionCredentialLabel } from '../../shared/model-connection-form'
import type { LLMModelFetchResult, ModelConnectionProfile, ModelRouteProfile, ModelRoutePurpose } from '../../shared/types'
import { addConnectionModel, enabledConnectionModelIds, normalizeConnectionModels, removeConnectionModel, setConnectionModelEnabled } from '../../shared/llm-model-fetch'
import { ModelConnectionCard } from './ModelConnectionCard'
import { ModelConnectionList } from './ModelConnectionList'
import { ModelUsageArrangements } from './ModelUsageArrangements'
import { MODEL_ROUTE_PURPOSES as PURPOSES } from '../../shared/model-routing'
import { useToast } from '../Toast'
import { SettingCard } from './SettingsFields'
import { ModelConnectionForm } from './ModelConnectionForm'
import { CONNECTION_ADAPTERS, CONNECTION_PRESETS, CONNECTION_SOURCE_OPTIONS, connectionDraftForSource, modelConnectionDraft, sameConnectionEndpoint, validConnectionDraft, type ModelConnectionDraft } from '../../shared/model-connection-form'

function parse<T>(raw: string, fallback: T): T { try { return JSON.parse(raw) as T } catch { return fallback } }

function withModels(connection: ModelConnectionProfile): ModelConnectionProfile {
  const models = normalizeConnectionModels(connection)
  return { ...connection, models, model: models[0]?.id ?? connection.model ?? '' }
}

export function ModelRoutingSettings({ connectionsRaw, routesRaw, onSave, onTestConnection, onFetchModels, beforeLeaveRef }: {
  beforeLeaveRef?: Ref<() => boolean>
  connectionsRaw: string
  routesRaw: string
  onSave: (connections: string, routes: string) => Promise<void>
  onTestConnection: (connection: ModelConnectionProfile, draftApiKey?: string) => Promise<{ ok: true; model: string; ms: number } | { ok: false; error: string }>
  onFetchModels: (connection: ModelConnectionProfile, draftApiKey?: string) => Promise<LLMModelFetchResult>
}) {
  const initialConnections = parse<ModelConnectionProfile[]>(connectionsRaw, []).map(withModels)
  const initialRoutes = parse<ModelRouteProfile[]>(routesRaw, [])
  const [connections, setConnections] = useState<ModelConnectionProfile[]>(initialConnections)
  const [routes, setRoutes] = useState<ModelRouteProfile[]>(initialRoutes)
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState<ModelConnectionProfile>({ id: '', name: '', baseUrl: '', model: '', apiKey: '', enabled: true, models: [] })
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const mounted = useRef(false)
  const testRequests = useRef(new Map<string, symbol>())
  const fetchRequests = useRef(new Map<string, symbol>())
  const { toast } = useToast()
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; testRequests.current.clear(); fetchRequests.current.clear() }
  }, [])
  // 背景：从聊天页「管理模型设置…」直达模型页时，本组件会在 settings.get() 异步返回前先以空快照挂载。
  // 设计意图：监听外部 connectionsRaw / routesRaw 变化同步到本地列表状态，避免直达模型页永久停留在空态。
  // 关键约束：保存进行中（saving.current）跳过覆盖；仅同步已持久化列表，不清空用户当前编辑草稿。
  useEffect(() => {
    if (saving.current) return
    setConnections(parse<ModelConnectionProfile[]>(connectionsRaw, []).map(withModels))
    setRoutes(parse<ModelRouteProfile[]>(routesRaw, []))
  }, [connectionsRaw, routesRaw])
  const [testState, setTestState] = useState<Record<string, 'idle' | 'testing' | 'success' | 'error'>>({})
  const [testError, setTestError] = useState<Record<string, string>>({})
  const [fetchState, setFetchState] = useState<Record<string, 'idle' | 'loading' | 'success' | 'error' | 'unsupported'>>({})
  const [fetchError, setFetchError] = useState<Record<string, { message: string; retryable: boolean }>>({})
  const [fetchedModels, setFetchedModels] = useState<Record<string, string[]>>({})
  const [modelDrafts, setModelDrafts] = useState<Record<string, string>>({})
  // 背景：连接草稿不在父级自动保存队列；意图：导航先检查，不静默写入半填配置；约束：忙碌时也必须留页，普通防抖保存不调用此检查。
  const canLeave = useCallback(() => {
    if (saving.current) {
      toast('模型设置正在保存，请稍后再离开。', 'warning')
      return false
    }
    const original = connections.find((item) => item.id === editing)
    const changed = editing !== null && (editing === 'new' || !original
      || JSON.stringify(modelConnectionDraft(draft)) !== JSON.stringify(modelConnectionDraft(original)) || Boolean(draft.apiKey))
    if (changed || connections.some((connection) => modelDrafts[connection.id]?.trim())) {
      toast('模型设置有未保存内容，请先保存、取消编辑或清空模型输入。', 'warning')
      return false
    }
    return true
  }, [connections, draft, editing, modelDrafts, toast])
  useImperativeHandle(beforeLeaveRef, () => canLeave, [canLeave])
  useEffect(() => {
    if (!window.electronAPI) return
    // 桌面重载和退出不经过应用导航；沿用同一留页判定，避免悄悄写入未确认凭据。
    // Electron 默认尊重取消卸载；主进程不能在 will-prevent-unload 中强行放行。
    const preventDraftLoss = (event: BeforeUnloadEvent) => {
      if (canLeave()) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', preventDraftLoss)
    return () => window.removeEventListener('beforeunload', preventDraftLoss)
  }, [canLeave])
  // 背景：同 id 可换端点或凭据；意图：保存成功后撤销旧请求和缓存；约束：失败保存及仅改名 / 用途不得误清理结果。
  const invalidateConnectionResults = (id: string, discovery = true) => {
    testRequests.current.delete(id)
    setTestState((current) => ({ ...current, [id]: 'idle' }))
    setTestError((current) => ({ ...current, [id]: '' }))
    if (!discovery) return
    fetchRequests.current.delete(id)
    setFetchState((current) => ({ ...current, [id]: 'idle' }))
    setFetchError((current) => { const next = { ...current }; delete next[id]; return next })
    setFetchedModels((current) => { const next = { ...current }; delete next[id]; return next })
  }
  const available = useMemo(() => connections.flatMap((connection) => connection.enabled
    ? enabledConnectionModelIds(connection).map((model) => ({ connection, value: `${connection.id}::${model}`, model }))
    : []), [connections])

  const persist = async (nextConnections: ModelConnectionProfile[], nextRoutes: ModelRouteProfile[]) => {
    if (saving.current) return false
    saving.current = true
    setBusy(true)
    try {
      await onSave(JSON.stringify(nextConnections), JSON.stringify(nextRoutes))
      if (!mounted.current) return false
      for (const previous of connections) {
        const next = nextConnections.find((item) => item.id === previous.id)
        if (!next || !sameConnectionEndpoint(previous, next) || Boolean(next.apiKey?.trim()) || previous.enabled !== next.enabled) {
          invalidateConnectionResults(previous.id)
        } else if ((enabledConnectionModelIds(previous)[0] || previous.model) !== (enabledConnectionModelIds(next)[0] || next.model)) {
          invalidateConnectionResults(previous.id, false)
        }
      }
      setConnections(nextConnections.map(({ apiKey, ...connection }) => ({
        ...connection, apiKey: '', hasApiKey: Boolean(apiKey?.trim() || connection.hasApiKey),
      })))
      setRoutes(nextRoutes)
      return true
    } catch {
      if (mounted.current) toast('模型设置保存未完成，当前编辑内容已保留，请重试。', 'error')
      return false
    } finally {
      saving.current = false
      if (mounted.current) setBusy(false)
    }
  }
  const openAdd = () => { setEditing('new'); setDraft({ ...connectionDraftForSource('relay'), id: `connection-${crypto.randomUUID()}`, model: '', enabled: true, models: [] }) }
  const openEdit = (connection: ModelConnectionProfile) => { setEditing(connection.id); setDraft({ ...connection, apiKey: '' }) }
  const changeDraft = (value: ModelConnectionDraft) => {
    const saved = connections.find((item) => item.id === draft.id)
    setDraft({ ...draft, ...value, hasApiKey: Boolean(saved?.hasApiKey && sameConnectionEndpoint(saved, value)) })
  }
  const saveDraft = async () => {
    if (!validConnectionDraft({ ...modelConnectionDraft(draft), apiKey: draft.apiKey ?? '' })) return
    const next = editing === 'new'
      ? [...connections, withModels({ ...draft, name: draft.name.trim(), baseUrl: draft.baseUrl.trim() })]
      : connections.map((item) => item.id === draft.id
        ? withModels({
            ...item,
            ...draft,
            name: draft.name.trim(),
            baseUrl: draft.baseUrl.trim(),
          })
        : item)
    if (await persist(next, routes)) {
      setEditing(null)
      setDraft({ id: '', name: '', baseUrl: '', model: '', apiKey: '', enabled: true, models: [] })
    }
  }
  const remove = async (id: string) => {
    const next = connections.filter((item) => item.id !== id)
    const nextRoutes = routes.filter((item) => item.connectionId !== id)
    await persist(next, nextRoutes)
  }
  const persistModels = async (connectionId: string, updater: (connection: ModelConnectionProfile) => ModelConnectionProfile) => {
    const next = connections.map((item) => item.id === connectionId ? withModels(updater(item)) : item)
    const nextRoutes = routes.filter((route) => {
      const connection = next.find((item) => item.id === route.connectionId)
      return Boolean(connection && enabledConnectionModelIds(connection).includes(route.model))
    })
    return persist(next, nextRoutes)
  }
  const testConnection = async (connection: ModelConnectionProfile, draftApiKey?: string) => {
    if (testRequests.current.has(connection.id)) return
    const model = enabledConnectionModelIds(connection)[0] || connection.model
    if (!model) {
      setTestState((current) => ({ ...current, [connection.id]: 'error' }))
      setTestError((current) => ({ ...current, [connection.id]: '请先添加一个模型 ID' }))
      return
    }
    setTestState((current) => ({ ...current, [connection.id]: 'testing' }))
    setTestError((current) => ({ ...current, [connection.id]: '' }))
    const token = Symbol()
    testRequests.current.set(connection.id, token)
    const result = await onTestConnection({ ...connection, model }, draftApiKey)
      .catch(() => ({ ok: false as const, error: '连接测试未完成，请重试' }))
    if (!mounted.current || testRequests.current.get(connection.id) !== token) return
    testRequests.current.delete(connection.id)
    if (result.ok) setTestState((current) => ({ ...current, [connection.id]: 'success' }))
    else {
      setTestState((current) => ({ ...current, [connection.id]: 'error' }))
      setTestError((current) => ({ ...current, [connection.id]: result.error }))
    }
  }
  const fetchModels = async (connection: ModelConnectionProfile, draftApiKey?: string) => {
    if (fetchRequests.current.has(connection.id)) return
    setFetchState((current) => ({ ...current, [connection.id]: 'loading' }))
    setFetchError((current) => { const next = { ...current }; delete next[connection.id]; return next })
    const token = Symbol()
    fetchRequests.current.set(connection.id, token)
    const result = await onFetchModels(connection, draftApiKey)
      .catch(() => ({ ok: false as const, error: '模型列表获取未完成，请重试', reason: 'network' as const, retryable: true }))
    if (!mounted.current || fetchRequests.current.get(connection.id) !== token) return
    fetchRequests.current.delete(connection.id)
    if (result.ok) {
      setFetchedModels((current) => ({ ...current, [connection.id]: result.models }))
      if (result.capabilities && Object.keys(result.capabilities).length > 0) {
        await persistModels(connection.id, item => {
          const existing = new Map(normalizeConnectionModels(item).map(model => [model.id, model]))
          for (const modelId of result.models) {
            const capability = result.capabilities?.[modelId]
            const current = existing.get(modelId) ?? { id: modelId, enabled: true }
            existing.set(modelId, { ...current, ...capability })
          }
          return { ...item, models: Array.from(existing.values()) }
        })
      }
      setFetchState((current) => ({ ...current, [connection.id]: 'success' }))
      return
    }
    setFetchState((current) => ({ ...current, [connection.id]: result.reason === 'unsupported' ? 'unsupported' : 'error' }))
    setFetchError((current) => ({ ...current, [connection.id]: { message: result.error, retryable: result.retryable } }))
  }
  const submitModelDraft = async (connection: ModelConnectionProfile) => {
    const modelId = (modelDrafts[connection.id] ?? '').trim()
    if (!modelId || enabledConnectionModelIds(connection).includes(modelId) || normalizeConnectionModels(connection).some((item) => item.id === modelId)) return
    if (await persistModels(connection.id, (item) => ({ ...item, ...addConnectionModel(item, modelId) }))) {
      setModelDrafts((current) => ({ ...current, [connection.id]: '' }))
    }
  }
  const addRoute = async (purpose: ModelRoutePurpose, value: string) => {
    if (!value) return
    const [connectionId, model] = value.split('::')
    if (!connectionId || !model) return
    if (routes.some((item) => item.purpose === purpose && item.connectionId === connectionId && item.model === model)) return
    const next = [...routes, { purpose, connectionId, model, enabled: true }]
    await persist(connections, next)
  }
  const reorderRoute = async (purpose: ModelRoutePurpose, fromIndex: number, toIndex: number) => {
    const current = routes.filter((item) => item.purpose === purpose)
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= current.length || toIndex >= current.length) return
    const nextPurpose = [...current]
    const [moved] = nextPurpose.splice(fromIndex, 1)
    nextPurpose.splice(toIndex, 0, moved)
    const next = [...routes.filter((item) => item.purpose !== purpose), ...nextPurpose]
    await persist(connections, next)
  }
  const moveRoute = async (purpose: ModelRoutePurpose, index: number, direction: -1 | 1) => {
    const current = routes.filter((item) => item.purpose === purpose)
    const target = index + direction
    if (target < 0 || target >= current.length) return
    const nextPurpose = [...current]
    ;[nextPurpose[index], nextPurpose[target]] = [nextPurpose[target], nextPurpose[index]]
    const next = [...routes.filter((item) => item.purpose !== purpose), ...nextPurpose]
    await persist(connections, next)
  }

  const connectionForm = <ModelConnectionForm value={{ ...modelConnectionDraft(draft), apiKey: draft.apiKey ?? '' }}
    editing={editing !== 'new'} busy={busy} hasApiKey={draft.hasApiKey} onChange={changeDraft}
    onCancel={() => { setEditing(null); setDraft({ id: '', name: '', baseUrl: '', model: '', apiKey: '', enabled: true }) }} onSave={() => void saveDraft()} />

  // 背景：SettingsPanel 用 LAYOUT_CLASSES.section（space-y-[...]）分隔模型路由区块与下方的“高级设置”卡片。
  // 设计意图：移除 fieldset 上的 m-0（fieldset 默认边距已由 Preflight 重置，无需手写 m-0 清零）。
  // 关键约束：Tailwind v4 的 space-y-* 经 :where(...) 编译为零权重，切勿恢复 m-0，否则会覆盖父级区块间距导致两张卡片贴死。
  return <fieldset disabled={busy} className="min-w-0 space-y-4 border-0 p-0" data-testid="settings-model-routing" aria-busy={busy}>
    <ModelUsageArrangements purposes={PURPOSES} routes={routes} disabled={busy}
      options={available.map(({ connection, value, model }) => ({ value, label: `${connection.name} · ${model}` }))}
      routeLabel={route => `${connections.find(item => item.id === route.connectionId)?.name || route.connectionId} · ${route.model}`}
      onAdd={(purpose, value) => { void addRoute(purpose, value) }}
      onMove={(purpose, index, direction) => { void moveRoute(purpose, index, direction) }}
      onReorder={(purpose, fromIndex, toIndex) => { void reorderRoute(purpose, fromIndex, toIndex) }}
      onToggle={route => { void persist(connections, routes.map(item => item === route ? { ...item, enabled: !item.enabled } : item)) }}
      onRemove={route => { void persist(connections, routes.filter(item => item !== route)) }} />
    <ModelConnectionList count={connections.length} onAdd={openAdd} disabled={busy || editing !== null}>
          {connections.map(connection => <ModelConnectionCard key={connection.id} id={connection.id} name={connection.name}
            sourceLabel={CONNECTION_SOURCE_OPTIONS.find(item => item.id === connection.source)?.label ?? '自定义连接'}
            providerLabel={CONNECTION_PRESETS.find(item => item.providerId === connection.presetId)?.label ?? CONNECTION_ADAPTERS.find(item => item.provider === connection.provider)?.label ?? '自动识别'}
            custom={connection.source === 'custom'} enabled={connection.enabled} baseUrl={connection.baseUrl}
            credentialLabel={connectionCredentialLabel(connection)} hasApiKey={Boolean(connection.hasApiKey)} models={normalizeConnectionModels(connection)}
            draft={modelDrafts[connection.id] ?? ''} onDraftChange={value => setModelDrafts(current => ({ ...current, [connection.id]: value }))}
            onSubmitModel={() => { void submitModelDraft(connection) }}
            onAddModel={modelId => { void persistModels(connection.id, item => ({ ...item, ...addConnectionModel(item, modelId) })) }}
            onToggleModel={model => { void persistModels(connection.id, item => ({ ...item, ...setConnectionModelEnabled(item, model.id, !model.enabled) })) }}
            onRemoveModel={modelId => { void persistModels(connection.id, item => ({ ...item, ...removeConnectionModel(item, modelId) })) }}
            onEdit={() => openEdit(connection)} onDelete={() => { void remove(connection.id) }}
            onTest={() => { void testConnection(connection) }} onFetch={() => { void fetchModels(connection) }}
            testState={testState[connection.id] ?? 'idle'} testMessage={testState[connection.id] === 'error' ? testError[connection.id] : undefined}
            fetchState={fetchState[connection.id] ?? 'idle'} fetchMessage={fetchError[connection.id]?.message} fetchRetryable={fetchError[connection.id]?.retryable}
            fetchedModels={fetchedModels[connection.id] ?? []} busy={busy} editing={editing === connection.id ? connectionForm : undefined} />)}
    </ModelConnectionList>
    {editing === 'new' && <SettingCard>{connectionForm}</SettingCard>}
  </fieldset>
}
