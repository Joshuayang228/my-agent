import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { ArrowLeft, ArrowUpRight, Check, ChevronDown, ChevronRight, Copy, Search } from 'lucide-react'
import type { AgentAssetUsageEvidence, DebugEvidenceScope, ModelContextAsset, UnifiedEvalCasePreview } from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { EmptyState } from '../foundation/EmptyState'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { TextField } from '../foundation/TextField'
import { reviewSpacingStyle } from './asset-review-layout'
import { StructuredJsonSummary } from './StructuredJsonSummary'
import {
  collectPromptRoleFilePaths,
  EVAL_ASSET_BUCKETS,
  formatAssetDisplayName,
  formatAssetUsageTitle,
  formatCatalogItemDisplayName,
  isRuleAssetDuplicatedInPrompts,
  isRuleOrArchiveAsset,
  matchesAssetCategoryFilter,
  matchesAssetSearchQuery,
  OTHER_ROLES_ASSET_BUCKET,
  partitionAssetsByRoleBucket,
  registeredAssetBody,
  registeredAssetDisplayGroup,
  resolveAssetRoleBucket,
  resolveEvalDisplayGroup,
  resolveRuleAssetBucket,
  resolveRuleDisplayGroup,
  RULE_ASSET_BUCKETS,
  SHARED_ASSET_BUCKET,
  sortRegisteredAssetsForDisplay,
  uniqueRegisteredAssets,
  type AssetRoleBucket,
  type EvalAssetBucket,
  type RuleAssetBucket,
} from './registered-asset-review'
import './prompt-review.css'

export type RegisteredAssetWorkbenchMode = 'prompts' | 'rules' | 'eval-cases'

/**
 * 生产提示词、系统规则与评测题库统一只读目录工作台。
 *
 * 背景：此前「提示词与资产」页把 120 项提示词与 335 项非提示词资产塞进同一 5 选 1 下拉框，
 *       与「技能、工具与 MCP」「质量验收」重复且造成大量 JSON 噪音。
 * 设计意图：通过 mode 拆分为 3 个边界清晰的纯粹视图——
 *           - prompts（「提示词」）：只看 120 项提示词，按通用模板与角色互斥切分，无多余下拉框；
 *           - rules（「规则与出厂档案」）：按安全与权限 / 记忆策略 / 伙伴生活规则 / 模型与预设 / 角色出厂档案 5 桶展示，JSON 自动转结构化摘要表；
 *           - eval-cases（「质量验收 · 题库与判据」）：按 Case / Grader / Judge 展示自动化验收定义。
 * 关键约束：只读、不试跑模型、不回填历史；所有计数与条目均来自主进程唯一注册表，且 focusKey 跨类型跳转始终兜底展示。
 */
export function RegisteredAssetWorkbench({
  scope,
  revision,
  focusKey,
  onUsage,
  mode = 'prompts',
}: {
  scope: DebugEvidenceScope | null
  revision: number
  focusKey: string
  onUsage: (item: AgentAssetUsageEvidence) => void
  mode?: RegisteredAssetWorkbenchMode
}) {
  const [assets, setAssets] = useState<ModelContextAsset[] | null>(null)
  const [query, setQuery] = useState('')
  const [roleBucket, setRoleBucket] = useState<AssetRoleBucket>(SHARED_ASSET_BUCKET)
  const [ruleBucket, setRuleBucket] = useState<RuleAssetBucket>('character-archives')
  const [evalBucket, setEvalBucket] = useState<EvalAssetBucket>('eval-case')
  const [selectedKey, setSelectedKey] = useState(focusKey)
  const [detailOpen, setDetailOpen] = useState(Boolean(focusKey))
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const initializedScopeRef = useRef('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)
  const [copyStatus, setCopyStatus] = useState<{ key: string; text: string } | null>(null)
  const [copiedSource, setCopiedSource] = useState('')
  const [usageRequested, setUsageRequested] = useState('')
  const [usageReload, setUsageReload] = useState(0)
  const [usageSnapshot, setUsageSnapshot] = useState<{ key: string; records: AgentAssetUsageEvidence[]; total: number } | null>(null)
  const [usageError, setUsageError] = useState('')
  const [usageLoading, setUsageLoading] = useState(false)
  const [evalCasePreview, setEvalCasePreview] = useState<UnifiedEvalCasePreview | null>(null)
  const usage = usageSnapshot?.key === selectedKey ? usageSnapshot : null
  const buttons = useRef(new Map<string, HTMLButtonElement>())

  const roles = useMemo(() => scope?.roles ?? [], [scope?.roles])
  const roleOrder = useMemo(() => roles.map(r => r.id), [roles])
  const knownRoleIds = useMemo(() => new Set(roleOrder), [roleOrder])
  const roleNameById = useMemo(() => new Map(roles.map(r => [r.id, r.name])), [roles])

  useEffect(() => {
    let current = true
    setError('')
    setLoading(true)
    if (!window.electronAPI?.debug?.modelContextAssets) {
      setLoading(false)
      setError('此页面需要桌面应用的诊断接口')
      return
    }
    window.electronAPI.debug.modelContextAssets().then((data) => {
      if (!current) return
      setAssets(uniqueRegisteredAssets(data))
    }).catch(() => {
      if (current) setError('目录读取失败；已有定义保持为上次成功结果')
    }).finally(() => {
      if (current) setLoading(false)
    })
    return () => { current = false }
  }, [revision, reload])

  // 当前 mode 下的全量资产：所有顶层胶囊均基于同一集合严格互斥切分，保证 胶囊之和 === 当前页总数
  const modeAssets = useMemo(() => {
    if (!assets) return []
    if (mode === 'prompts') return assets.filter(a => matchesAssetCategoryFilter(a, 'prompts'))
    if (mode === 'rules') {
      const promptRolePaths = collectPromptRoleFilePaths(assets)
      return assets.filter(a => isRuleOrArchiveAsset(a) && !isRuleAssetDuplicatedInPrompts(a, promptRolePaths))
    }
    return assets.filter(a => matchesAssetCategoryFilter(a, 'evals'))
  }, [assets, mode])

  const promptPartitioned = useMemo(
    () => (mode === 'prompts' ? partitionAssetsByRoleBucket(modeAssets, knownRoleIds) : new Map<AssetRoleBucket, ModelContextAsset[]>()),
    [mode, modeAssets, knownRoleIds],
  )

  const rulePartitioned = useMemo(() => {
    const map = new Map<RuleAssetBucket, ModelContextAsset[]>()
    if (mode !== 'rules') return map
    for (const asset of modeAssets) {
      const b = resolveRuleAssetBucket(asset)
      const list = map.get(b)
      if (list) list.push(asset)
      else map.set(b, [asset])
    }
    return map
  }, [mode, modeAssets])

  const evalPartitioned = useMemo(() => {
    const map = new Map<EvalAssetBucket, ModelContextAsset[]>()
    if (mode !== 'eval-cases') return map
    for (const asset of modeAssets) {
      const b = asset.assetType as EvalAssetBucket
      const list = map.get(b)
      if (list) list.push(asset)
      else map.set(b, [asset])
    }
    return map
  }, [mode, modeAssets])

  const activePillId = mode === 'prompts' ? roleBucket : mode === 'rules' ? ruleBucket : evalBucket

  const pills = useMemo(() => {
    if (mode === 'prompts') {
      const sharedCount = (promptPartitioned.get(SHARED_ASSET_BUCKET) ?? []).length
      const list: Array<{ id: string; label: string; kindLabel?: string; count: number }> = []
      if (sharedCount > 0 || modeAssets.length === 0) {
        list.push({ id: SHARED_ASSET_BUCKET, label: '通用模板', count: sharedCount })
      }
      for (const role of roles) {
        const count = (promptPartitioned.get(role.id) ?? []).length
        if (count > 0) {
          list.push({
            id: role.id,
            label: role.name,
            kindLabel: role.kind === 'protagonist' ? '主角' : role.kind === 'cast' ? '朋友' : undefined,
            count,
          })
        }
      }
      const otherRoleCount = (promptPartitioned.get(OTHER_ROLES_ASSET_BUCKET) ?? []).length
      if (otherRoleCount > 0) {
        list.push({ id: OTHER_ROLES_ASSET_BUCKET, label: '其他角色', count: otherRoleCount })
      }
      return list
    }
    if (mode === 'rules') {
      return RULE_ASSET_BUCKETS
        .map(b => ({ id: b.id, label: b.label, count: (rulePartitioned.get(b.id) ?? []).length }))
        .filter(p => p.count > 0)
    }
    return EVAL_ASSET_BUCKETS
      .map(b => ({ id: b.id, label: b.label, count: (evalPartitioned.get(b.id) ?? []).length }))
      .filter(p => p.count > 0)
  }, [mode, promptPartitioned, rulePartitioned, evalPartitioned, modeAssets.length, roles])

  // 若当前胶囊为空，自动落到第一个非空胶囊
  useEffect(() => {
    if (!assets || pills.length === 0) return
    if (!pills.some(p => p.id === activePillId)) {
      const firstId = pills[0].id
      if (mode === 'prompts') setRoleBucket(firstId as AssetRoleBucket)
      else if (mode === 'rules') setRuleBucket(firstId as RuleAssetBucket)
      else setEvalBucket(firstId as EvalAssetBucket)
    }
  }, [assets, pills, activePillId, mode])

  // 外部 focusKey 跳转：自动切到对应胶囊并展开对应分组
  useEffect(() => {
    if (!focusKey || !assets) return
    const target = assets.find(a => a.key === focusKey)
    setSelectedKey(focusKey)
    setDetailOpen(true)
    if (!target) return
    setQuery('')
    if (mode === 'prompts' && matchesAssetCategoryFilter(target, 'prompts')) {
      const targetBucket = resolveAssetRoleBucket(target, knownRoleIds)
      setRoleBucket(targetBucket)
      setExpanded(prev => new Set(prev).add(registeredAssetDisplayGroup(target, targetBucket).label))
    } else if (mode === 'rules' && isRuleOrArchiveAsset(target)) {
      const targetBucket = resolveRuleAssetBucket(target)
      setRuleBucket(targetBucket)
      const groupLabel = resolveRuleDisplayGroup(target, targetBucket, knownRoleIds, roleNameById, roleOrder).label
      setExpanded(prev => new Set(prev).add(groupLabel))
    } else if (mode === 'eval-cases' && matchesAssetCategoryFilter(target, 'evals')) {
      setEvalBucket(target.assetType as EvalAssetBucket)
      setExpanded(prev => new Set(prev).add(resolveEvalDisplayGroup(target).label))
    }
  }, [focusKey, assets, mode, knownRoleIds, roleNameById, roleOrder])

  // 当前可见列表与分组
  const { filtered, groupedEntries } = useMemo(() => {
    if (!assets) return { filtered: [] as ModelContextAsset[], groupedEntries: [] as Array<[string, ModelContextAsset[]]> }
    const needle = query.trim()

    if (mode === 'prompts') {
      const sourceList = needle
        ? modeAssets.filter(asset => matchesAssetSearchQuery(asset, needle))
        : (promptPartitioned.get(roleBucket) ?? [])
      const displayBucket = needle ? SHARED_ASSET_BUCKET : roleBucket
      const sorted = sortRegisteredAssetsForDisplay(sourceList, displayBucket)
      const map = new Map<string, ModelContextAsset[]>()
      for (const asset of sorted) {
        const group = registeredAssetDisplayGroup(asset, displayBucket).label
        const list = map.get(group)
        if (list) list.push(asset)
        else map.set(group, [asset])
      }
      return { filtered: sorted, groupedEntries: [...map.entries()] }
    }

    if (mode === 'rules') {
      const sourceList = needle
        ? modeAssets.filter(asset => matchesAssetSearchQuery(asset, needle))
        : (rulePartitioned.get(ruleBucket) ?? [])
      const withGroup = sourceList.map(asset => {
        const rb = needle ? resolveRuleAssetBucket(asset) : ruleBucket
        const group = needle
          ? {
            label: RULE_ASSET_BUCKETS.find(b => b.id === rb)?.label ?? '其他',
            priority: RULE_ASSET_BUCKETS.findIndex(b => b.id === rb) * 10,
          }
          : resolveRuleDisplayGroup(asset, rb, knownRoleIds, roleNameById, roleOrder)
        return { asset, group }
      })
      withGroup.sort((a, b) => a.group.priority - b.group.priority)
      const sorted = withGroup.map(item => item.asset)
      const map = new Map<string, ModelContextAsset[]>()
      for (const { asset, group } of withGroup) {
        const list = map.get(group.label)
        if (list) list.push(asset)
        else map.set(group.label, [asset])
      }
      return { filtered: sorted, groupedEntries: [...map.entries()] }
    }

    // eval-cases
    const sourceList = needle
      ? modeAssets.filter(asset => matchesAssetSearchQuery(asset, needle))
      : (evalPartitioned.get(evalBucket) ?? [])
    const withGroup = sourceList.map(asset => ({ asset, group: resolveEvalDisplayGroup(asset) }))
    withGroup.sort((a, b) => a.group.priority - b.group.priority)
    const sorted = withGroup.map(item => item.asset)
    const map = new Map<string, ModelContextAsset[]>()
    for (const { asset, group } of withGroup) {
      const list = map.get(group.label)
      if (list) list.push(asset)
      else map.set(group.label, [asset])
    }
    return { filtered: sorted, groupedEntries: [...map.entries()] }
  }, [assets, query, mode, modeAssets, promptPartitioned, rulePartitioned, evalPartitioned, roleBucket, ruleBucket, evalBucket, knownRoleIds, roleNameById, roleOrder])

  // 仅在切换 mode 或胶囊时初始化默认展开状态，允许用户自由收起全部组
  useEffect(() => {
    if (!assets || groupedEntries.length === 0) return
    const scopeKey = `${mode}::${activePillId}`
    if (initializedScopeRef.current === scopeKey) return
    initializedScopeRef.current = scopeKey
    // 模型与预设下默认仅展开第一组（路由/窗口/容灾策略），将 20+ 厂商预设折叠在下方
    if (mode === 'rules' && ruleBucket === 'model') {
      setExpanded(new Set([groupedEntries[0][0]]))
      return
    }
    setExpanded(
      groupedEntries.length <= 2
        ? new Set(groupedEntries.map(([g]) => g))
        : new Set([groupedEntries[0][0]]),
    )
  }, [assets, mode, activePillId, ruleBucket, groupedEntries])

  // 切换筛选后默认选中首条，告别右侧空白
  useEffect(() => {
    if (!assets || filtered.length === 0) return
    const stillVisible = selectedKey && filtered.some(a => a.key === selectedKey)
    if (!stillVisible && !focusKey) {
      setSelectedKey(filtered[0].key)
      setUsageRequested('')
      setCopyStatus(null)
    }
  }, [assets, filtered, selectedKey, focusKey])

  const selected = assets?.find(asset => asset.key === selectedKey)

  useEffect(() => {
    if (mode !== 'eval-cases' || selected?.assetType !== 'eval-case') {
      setEvalCasePreview(null)
      return
    }
    const caseId = selected.key.replace(/^eval-case:/, '')
    const api = window.electronAPI?.debug?.evalUnifiedCasePreview
    if (!caseId || !api) {
      setEvalCasePreview(null)
      return
    }
    let alive = true
    void api({ caseId }).then((preview) => {
      if (alive) setEvalCasePreview(preview)
    }).catch(() => {
      if (alive) setEvalCasePreview(null)
    })
    return () => { alive = false }
  }, [mode, selected?.assetType, selected?.key])

  useEffect(() => {
    let current = true
    setUsageError('')
    setUsageLoading(false)
    if (!selectedKey || usageRequested !== selectedKey) return
    if (!window.electronAPI?.debug?.assetUsageQuery) {
      setUsageError('调用诊断接口不可用；调用数量未知')
      return
    }
    setUsageLoading(true)
    window.electronAPI.debug.assetUsageQuery({ assetKey: selectedKey, limit: 50 })
      .then((data) => { if (current) setUsageSnapshot({ ...data, key: selectedKey }) })
      .catch(() => { if (current) setUsageError('实际调用读取失败') })
      .finally(() => { if (current) setUsageLoading(false) })
    return () => { current = false }
  }, [selectedKey, usageRequested, revision, usageReload])

  const missing = Boolean(assets && selectedKey && !selected)
  const body = selected ? registeredAssetBody(selected) : null
  const isStructuredJson = Boolean(
    selected
    && body
    && (['schema', 'data'].includes(selected.contentKind) || mode !== 'prompts')
    && body.trim().startsWith('{'),
  )

  const searchPlaceholder = mode === 'prompts'
    ? '搜索标题、正文内容、变量或文件路径'
    : mode === 'rules'
      ? '搜索规则名称、参数字段或文件路径'
      : '搜索评测题目、评分判据或套件名称'

  const summaryLabel = `共 ${modeAssets.length} 项`

  const copyBody = async () => {
    if (body === null || !selected) return
    const key = selected.key
    try {
      await navigator.clipboard.writeText(body)
      setCopyStatus({ key, text: '已复制' })
      window.setTimeout(() => setCopyStatus(prev => (prev?.key === key ? null : prev)), 1500)
    } catch {
      setCopyStatus({ key, text: '复制失败' })
    }
  }

  const clearFilters = () => {
    setQuery('')
    if (mode === 'prompts') setRoleBucket(SHARED_ASSET_BUCKET)
    else if (mode === 'rules') setRuleBucket('character-archives')
    else setEvalBucket('eval-case')
  }

  return (
    <section
      className="debug-prompt-workbench debug-prompt-review flex min-h-0 flex-1 flex-col gap-3"
      style={reviewSpacingStyle}
      data-testid={mode === 'prompts' ? 'registered-asset-workbench' : `registered-asset-workbench-${mode}`}
    >
      {(error || loading) && (
        <div className="debug-prompt-state" role={error ? 'alert' : 'status'}>
          <strong>{error ? (assets ? '刷新失败，保留上次目录' : '目录读取失败') : (assets ? '正在刷新目录…' : '正在读取目录…')}</strong>
          {error && (
            <>
              <p>{error}</p>
              <ActionButton variant="plain" onClick={() => setReload(value => value + 1)}>重试读取目录</ActionButton>
            </>
          )}
        </div>
      )}

      {/* 顶部栏：单行搜索 + 单排严格互斥胶囊（计数之和 === 右侧当前页总数） */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[220px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <TextField
              disabled={!assets}
              appearance="outlined"
              className="h-8 w-full pl-8 pr-3 text-[12.5px]"
              aria-label={searchPlaceholder}
              value={query}
              placeholder={searchPlaceholder}
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                setQuery(event.target.value)
                setSelectedKey('')
              }}
            />
          </label>
          {query.trim() && (
            <span className="tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
              命中 {filtered.length} 项
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="目录分组筛选">
            {pills.map((pill) => {
              const active = !query.trim() && activePillId === pill.id
              return (
                <ActionButton
                  key={pill.id}
                  type="button"
                  size="sm"
                  variant="plain"
                  disabled={!assets}
                  aria-pressed={active}
                  onClick={() => {
                    if (mode === 'prompts') setRoleBucket(pill.id as AssetRoleBucket)
                    else if (mode === 'rules') setRuleBucket(pill.id as RuleAssetBucket)
                    else setEvalBucket(pill.id as EvalAssetBucket)
                    setQuery('')
                    setSelectedKey('')
                    setUsageRequested('')
                  }}
                  className="gap-1.5"
                  style={active
                    ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                    : { color: 'var(--text-secondary)' }}
                >
                  <span>{pill.label}</span>
                  {'kindLabel' in pill && pill.kindLabel && (
                    <span className="text-[11px] opacity-70">{pill.kindLabel}</span>
                  )}
                  <span className="tabular-nums text-[11px] opacity-70">{pill.count}</span>
                </ActionButton>
              )
            })}
          </div>
          {assets && (
            <span className="tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
              {summaryLabel}
            </span>
          )}
        </div>
      </div>

      {!assets ? (
        <SurfaceCard padding="md">
          <p className="py-8 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
            读取成功后显示真实分组与定义；当前数量未知。
          </p>
        </SurfaceCard>
      ) : !filtered.length && !missing && !selected ? (
        <SurfaceCard padding="md">
          <EmptyState
            variant="minimal"
            title="当前筛选下没有匹配的条目"
            description="可清除搜索词或切换其他分组查看。"
            action={query ? <ActionButton size="sm" onClick={clearFilters}>清除搜索</ActionButton> : undefined}
          />
        </SurfaceCard>
      ) : (
        <div
          className="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[minmax(280px,0.68fr)_minmax(0,1.32fr)] lg:grid-rows-[minmax(0,1fr)]"
          data-detail-open={missing || (detailOpen && Boolean(selected))}
        >
          {/* 左栏：单张纸白卡片内的紧致树形目录 */}
          <SurfaceCard
            padding="none"
            className="scrollbar-hover min-h-0 overflow-y-auto py-2 lg:h-full"
            aria-label="资产分组目录"
          >
            {groupedEntries.map(([group, entries], groupIndex) => {
              const open = Boolean(query.trim()) || expanded.has(group)
              const prevGroup = groupIndex > 0 ? groupedEntries[groupIndex - 1][0] : ''
              const prevOpen = prevGroup ? (Boolean(query.trim()) || expanded.has(prevGroup)) : false
              const Icon = open ? ChevronDown : ChevronRight
              return (
                <section key={group} className={prevOpen ? 'mt-2.5' : groupIndex > 0 ? 'mt-0.5' : ''}>
                  <div className="px-2">
                    <ActionButton
                      variant="plain"
                      aria-label={`${group}，${entries.length} 项`}
                      aria-expanded={open}
                      onClick={() => setExpanded((prev) => {
                        const next = new Set(prev)
                        if (next.has(group)) next.delete(group)
                        else next.add(group)
                        return next
                      })}
                      className="flex !h-auto !min-h-[32px] w-full items-center !justify-between gap-2 rounded-[var(--radius-md)] !border-0 px-2 py-1.5 text-left"
                    >
                      <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        <Icon size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                        <span className="truncate">{group}</span>
                      </span>
                      <span className="shrink-0 whitespace-nowrap tabular-nums text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {entries.length}
                      </span>
                    </ActionButton>
                  </div>
                  {open && (
                    <div className="mt-0.5 space-y-0.5 px-2">
                      {entries.map((asset) => {
                        const isSelected = selectedKey === asset.key
                        const displayName = mode === 'prompts'
                          ? formatAssetDisplayName(asset, roleNameById, query.trim() ? SHARED_ASSET_BUCKET : roleBucket)
                          : formatCatalogItemDisplayName(asset, mode, group)
                        const assetBucket = resolveAssetRoleBucket(asset, knownRoleIds)
                        const scopeTag = mode === 'prompts' && query.trim()
                          ? (assetBucket === SHARED_ASSET_BUCKET ? '通用' : (roleNameById.get(assetBucket) ?? '其他'))
                          : ''
                        return (
                          <ActionButton
                            key={asset.key}
                            data-asset-key={asset.key}
                            ref={(node) => {
                              if (node) buttons.current.set(asset.key, node)
                              else buttons.current.delete(asset.key)
                            }}
                            variant="plain"
                            aria-pressed={isSelected}
                            onClick={() => {
                              setSelectedKey(asset.key)
                              setDetailOpen(true)
                              setUsageRequested('')
                              setCopyStatus(null)
                            }}
                            className="flex !h-auto !min-h-[34px] w-full items-center !justify-between gap-2 rounded-[var(--radius-md)] !border-0 pl-6 pr-2.5 py-1.5 text-left"
                            style={isSelected
                              ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                              : undefined}
                          >
                            <span
                              className="min-w-0 flex-1 truncate text-[13px]"
                              title={mode === 'eval-cases' && asset.assetType === 'eval-case' && asset.purpose && asset.purpose !== displayName ? `${displayName} · ${asset.purpose}` : displayName}
                              style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)', fontWeight: isSelected ? 500 : 400 }}
                            >
                              {mode === 'eval-cases' && asset.assetType === 'eval-case' && asset.purpose && asset.purpose !== displayName ? (
                                <>
                                  <span className="mr-1.5 tabular-nums text-[11.5px]" style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-muted)' }}>
                                    {displayName}
                                  </span>
                                  <span>{asset.purpose}</span>
                                </>
                              ) : (
                                displayName
                              )}
                            </span>
                            {scopeTag && (
                              <span className="shrink-0 whitespace-nowrap text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {scopeTag}
                              </span>
                            )}
                          </ActionButton>
                        )
                      })}
                    </div>
                  )}
                </section>
              )
            })}
          </SurfaceCard>

          {/* 右栏：单层白卡详情 */}
          <SurfaceCard padding="none" className="scrollbar-hover min-h-0 overflow-y-auto px-5 py-4 lg:h-full">
            <article aria-label="资产详情" className="space-y-4">
              {selected ? (
                <>
                  <ActionButton
                    variant="plain"
                    className="debug-candidate-mobile-back"
                    onClick={() => {
                      setDetailOpen(false)
                      requestAnimationFrame(() => buttons.current.get(selected.key)?.focus())
                    }}
                  >
                    <ArrowLeft size={14} /> 返回目录
                  </ActionButton>

                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="m-0 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }} title={selected.purpose}>
                        {formatAssetDisplayName(selected, roleNameById, SHARED_ASSET_BUCKET)}
                      </h3>
                      {selected.purpose && selected.purpose !== selected.name && (
                        <p className="mt-1 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>{selected.purpose}</p>
                      )}
                      {(() => {
                        const adaptLabel = selected.adaptationStatus === 'adapted'
                          ? '人物适配'
                          : selected.adaptationStatus === 'generic'
                            ? '通用协议'
                            : selected.adaptationStatus === 'character-independent'
                              ? '人物无关'
                              : selected.adaptationStatus === 'pending'
                                ? '待补齐'
                                : ''
                        const hasStatus = Boolean(selected.status && selected.status !== 'active')
                        const isDynamic = selected.mode === 'dynamic'
                        if (!adaptLabel && !isDynamic && !hasStatus) return null
                        return (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="资产状态标签">
                            {adaptLabel && <Badge tone="neutral">{adaptLabel}</Badge>}
                            {isDynamic && <Badge tone="accent">动态组装</Badge>}
                            {hasStatus && <Badge tone="neutral">状态：{selected.status}</Badge>}
                          </div>
                        )
                      })()}
                    </div>
                    {body !== null && (
                      <ActionButton size="sm" onClick={() => void copyBody()} className="shrink-0 gap-1.5">
                        {copyStatus?.key === selected.key ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copyStatus?.key === selected.key ? '已复制' : (isStructuredJson ? '复制 JSON' : '复制正文')}</span>
                      </ActionButton>
                    )}
                  </div>

                  {!filtered.some(asset => asset.key === selected.key) && (
                    <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                      此明确引用来自外部跳转，保留其详情供核对。
                    </p>
                  )}

                  {mode === 'eval-cases' && selected.assetType === 'eval-case' && evalCasePreview && (
                    <section aria-label="题目输入与提示词" className="space-y-2.5">
                      {evalCasePreview.messages.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
                            测试输入对话
                          </div>
                          {evalCasePreview.messages.map((msg, idx) => (
                            <div
                              key={idx}
                              className="rounded-xl px-3.5 py-2.5"
                              style={{
                                background: msg.role === 'user' ? 'var(--bg-secondary)' : 'transparent',
                                border: msg.role === 'user' ? 'none' : '1px solid var(--border-subtle)',
                              }}
                            >
                              <div className="mb-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {msg.role === 'user' ? '用户提问' : msg.role === 'assistant' ? '历史助手回复' : msg.role}
                              </div>
                              <pre
                                className="m-0 whitespace-pre-wrap break-words font-sans text-[12.5px] leading-relaxed"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {msg.content}
                              </pre>
                            </div>
                          ))}
                        </div>
                      )}

                      {evalCasePreview.systemPrompt && (
                        <details
                          className="rounded-xl border px-3.5 py-2.5 text-[12px]"
                          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
                        >
                          <summary className="cursor-pointer select-none font-medium" style={{ color: 'var(--text-secondary)' }}>
                            System Prompt（{evalCasePreview.systemPrompt.length} 字）
                            {evalCasePreview.toolNames.length > 0 ? ` · 工具：${evalCasePreview.toolNames.join(', ')}` : ''}
                          </summary>
                          <pre
                            className="scrollbar-stable mt-2 mb-0 max-h-[280px] overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11.5px] leading-relaxed"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {evalCasePreview.systemPrompt}
                          </pre>
                        </details>
                      )}
                    </section>
                  )}

                  <section aria-label="资产正文">
                    {body === null ? (
                      <p className="rounded-[var(--radius-md)] border px-3.5 py-3 text-[12.5px]" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}>
                        此项没有固定正文。内容由组装器在运行时动态生成，具体注入内容可在「调用链」或「当前上下文」中查看。
                      </p>
                    ) : isStructuredJson ? (
                      <StructuredJsonSummary raw={body} />
                    ) : (
                      <pre
                        className="w-full overflow-x-auto whitespace-pre-wrap break-words rounded-[var(--radius-md)] border px-4 py-3.5 text-[13px] leading-relaxed"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          background: 'var(--bg-primary)',
                          color: 'var(--text-primary)',
                          fontFamily: ['schema', 'data'].includes(selected.contentKind) ? 'var(--tabular-nums)' : 'var(--font-ui)',
                        }}
                      >
                        {body || '（空正文）'}
                      </pre>
                    )}
                  </section>

                  {selected.slots.length > 0 && (
                    <details key={`variables:${selected.key}`} className="pt-1">
                      <summary className="cursor-pointer text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                        模板变量（{selected.slots.length}）
                      </summary>
                      <div
                        className="mt-2 divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-1"
                        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
                      >
                        {selected.slots.map((slot) => (
                          <div
                            key={slot.name}
                            className="grid grid-cols-1 gap-x-3 gap-y-0.5 py-1.5 text-[12px] sm:grid-cols-[minmax(165px,0.34fr)_minmax(0,1fr)_auto] sm:items-baseline"
                          >
                            <code className="truncate font-mono font-medium" style={{ color: 'var(--accent-fg)' }} title={`{{${slot.name}}}`}>
                              {`{{${slot.name}}}`}
                            </code>
                            <span className="min-w-0 break-words tabular-nums text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                              {slot.source || '未登记'}
                            </span>
                            {slot.lifecycle && (
                              <span className="shrink-0 whitespace-nowrap text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {slot.lifecycle}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}

                  <details key={`source:${selected.key}`} className="pt-1">
                    <summary className="cursor-pointer text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      来源与版本指纹
                    </summary>
                    <dl className="mt-2.5 grid grid-cols-[72px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[12px]">
                      <dt style={{ color: 'var(--text-muted)' }}>源文件</dt>
                      <dd className="flex flex-wrap items-center gap-2 break-all font-mono" style={{ color: 'var(--text-primary)' }}>
                        <span>{selected.source}</span>
                        <ActionButton
                          type="button"
                          variant="plain"
                          size="sm"
                          onClick={() => {
                            void navigator.clipboard?.writeText(selected.source).then(() => {
                              setCopiedSource(selected.key)
                              window.setTimeout(() => setCopiedSource(prev => (prev === selected.key ? '' : prev)), 1500)
                            })
                          }}
                          className="!min-h-0 gap-1 !border-0 px-1.5 py-0 text-[11.5px]"
                          style={{ color: copiedSource === selected.key ? 'var(--success)' : 'var(--accent-fg)' }}
                        >
                          {copiedSource === selected.key ? <Check size={11} /> : <Copy size={11} />}
                          <span>{copiedSource === selected.key ? '已复制' : '复制路径'}</span>
                        </ActionButton>
                      </dd>
                      {selected.definitions?.length ? (
                        <>
                          <dt style={{ color: 'var(--text-muted)' }}>定义符号</dt>
                          <dd className="break-all whitespace-pre-wrap font-mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                            {selected.definitions.join('\n')}
                          </dd>
                        </>
                      ) : null}
                      <dt style={{ color: 'var(--text-muted)' }}>资产标识</dt>
                      <dd className="break-all font-mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>{selected.key}</dd>
                      {selected.featureKey && (
                        <>
                          <dt style={{ color: 'var(--text-muted)' }}>功能归属</dt>
                          <dd className="break-all font-mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>{selected.featureKey}</dd>
                        </>
                      )}
                      <dt style={{ color: 'var(--text-muted)' }}>版本指纹</dt>
                      <dd className="tabular-nums text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                        v{selected.version} · {selected.fingerprint}
                      </dd>
                    </dl>
                  </details>

                  <details
                    key={`calls:${selected.key}`}
                    className="pt-1"
                    onToggle={(event) => { if (event.currentTarget.open) setUsageRequested(selected.key) }}
                  >
                    <summary className="cursor-pointer text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      最近实际调用
                    </summary>
                    <div className="mt-2 space-y-2">
                      {usageLoading && (
                        <p role="status" className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                          {usage ? '正在刷新…' : '正在读取调用记录…'}
                        </p>
                      )}
                      {usageError && (
                        <div className="space-y-1.5">
                          <p role="alert" className="text-[12px]" style={{ color: 'var(--danger)' }}>{usageError}</p>
                          <ActionButton variant="plain" size="sm" onClick={() => setUsageReload(value => value + 1)}>重试读取</ActionButton>
                        </div>
                      )}
                      {usage && usage.records.length > 0 && (
                        <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-2 py-0.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}>
                          {usage.records.map((item) => {
                            const modelMeta = typeof item.metadata?.model === 'string' ? item.metadata.model : ''
                            const sessionShort = item.sessionId ? `会话 ${item.sessionId.slice(0, 6)}` : ''
                            const contextMeta = [modelMeta, sessionShort].filter(Boolean).join(' · ')
                            return (
                              <ActionButton
                                key={item.id}
                                variant="plain"
                                onClick={() => onUsage(item)}
                                className="flex !h-auto !min-h-0 w-full items-center !justify-between gap-2 rounded-[var(--radius-sm)] !border-0 px-2 py-2 text-left text-[12.5px]"
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <span
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{ background: item.status === 'success' ? 'var(--success)' : 'var(--danger)' }}
                                    aria-hidden="true"
                                  />
                                  <span className="shrink-0" style={{ color: 'var(--text-primary)' }}>{formatAssetUsageTitle(item)}</span>
                                  {contextMeta && (
                                    <span className="min-w-0 truncate tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                                      {contextMeta}
                                    </span>
                                  )}
                                </span>
                                <span className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                                  <span className="tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                                    {new Date(item.occurredAt).toLocaleString('zh-CN', { hour12: false })}
                                  </span>
                                  <ArrowUpRight size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                                </span>
                              </ActionButton>
                            )
                          })}
                        </div>
                      )}
                      {usage && !usageLoading && !usageError && (
                        <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                          {usage.total === 0
                            ? '当前范围还没有记录到该资产的调用。'
                            : `已显示最近 ${usage.records.length} / ${usage.total} 条调用关联（点击可跳转调用链）。`}
                        </p>
                      )}
                    </div>
                  </details>
                </>
              ) : missing ? (
                <div className="space-y-2 py-6 text-center" role="status">
                  <strong className="text-[13.5px]">引用的资产未在目录中找到</strong>
                  <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>不使用其他资产代替这个引用。</p>
                  <ActionButton size="sm" onClick={clearFilters}>返回目录</ActionButton>
                </div>
              ) : (
                <EmptyState
                  variant="minimal"
                  title="选择左侧条目查看详情"
                  description="点击左侧任意条目，查看定义正文、参数结构与真实调用记录。"
                />
              )}
            </article>
          </SurfaceCard>
        </div>
      )}
    </section>
  )
}
