import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, ChevronRight, Copy } from 'lucide-react'
import type { DebugPromptSnapshot } from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { SurfaceCard } from '../foundation/SurfaceCard'

type StabilityLayer = 'stable' | 'session' | 'runtime'

const STABILITY_META: Record<StabilityLayer, {
  label: string
  tone: 'neutral' | 'accent' | 'success'
  color: string
  hint: string
}> = {
  stable: {
    label: '稳定层',
    tone: 'neutral',
    color: 'var(--text-muted)',
    hint: '跨会话不变的核心规则与人物基线，最利于 Prompt 缓存命中',
  },
  session: {
    label: '会话层',
    tone: 'success',
    color: 'var(--success)',
    hint: '随人物成长与会话状态缓慢变化',
  },
  runtime: {
    label: '运行时',
    tone: 'accent',
    color: 'var(--accent-fg)',
    hint: '每轮实时注入的时间、位置、当下情境与输出契约',
  },
}

const MODULE_LABELS: Record<string, string> = {
  'platform-rules': '平台规则',
  'character-definition': '人物定义',
  'character-growth': '人物成长',
  'behavior-definition': '行为约定',
  'situational-context': '当下情境',
  'output-contract': '输出契约',
}

function formatModuleLabel(id: string): string {
  return Object.hasOwn(MODULE_LABELS, id) ? MODULE_LABELS[id] : id
}

/**
 * 最大余数法分配整数百分比，确保各分段百分比之和严格为 100%（避免四舍五入出现 101%）。
 */
function allocateRoundedPercentages(counts: readonly number[]): number[] {
  const total = counts.reduce((sum, n) => sum + Math.max(0, n), 0)
  if (total <= 0) return counts.map(() => 0)
  const raw = counts.map((n, idx) => {
    const exact = (Math.max(0, n) / total) * 100
    const floor = Math.floor(exact)
    return { idx, floor, remainder: exact - floor }
  })
  let missing = 100 - raw.reduce((sum, item) => sum + item.floor, 0)
  const byRemainder = [...raw].sort((a, b) => b.remainder - a.remainder)
  const result = raw.map((item) => item.floor)
  for (let i = 0; i < byRemainder.length && missing > 0; i += 1) {
    result[byRemainder[i].idx] += 1
    missing -= 1
  }
  return result
}

/**
 * 实时 System Prompt 上下文装配检视器。
 *
 * 背景：原「历史请求结构」Tab 与统一「调用链」重复；「全部展开」与底部「查看完整编译文本」亦重复承载全文阅读。
 * 设计意图：收口为纯粹的实时装配预览——顶部单张总览卡呈现主角、总量、复制全文与严格合计 100% 的三层稳定性占比，
 *           下方以中文主名 + 低对比英文 ID 的薄白卡按需展开，引用资产收拢为同款单张可折叠白卡。
 * 关键约束：仅只读调用 `debug.systemPrompt()`，不篡改编译结果。
 */
export function ContextInspectorPanel({
  revision = 0,
  onAsset,
}: {
  revision?: number
  onRecord?: (id: string) => void
  onAsset?: (key: string) => void
}) {
  const [liveSnapshot, setLiveSnapshot] = useState<DebugPromptSnapshot | null>(null)
  const [liveLoading, setLiveLoading] = useState(false)
  const [liveError, setLiveError] = useState('')
  const [liveCopied, setLiveCopied] = useState(false)
  const [copiedSource, setCopiedSource] = useState('')
  const [liveReload, setLiveReload] = useState(0)
  const [expandedModules, setExpandedModules] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    let current = true
    const debug = window.electronAPI?.debug
    if (!debug?.systemPrompt) {
      setLiveError('需要桌面诊断连接才能读取当前上下文装配。')
      return
    }
    setLiveLoading(true)
    setLiveError('')
    debug.systemPrompt()
      .then((snapshot) => {
        if (current) setLiveSnapshot(snapshot)
      })
      .catch(() => {
        if (current) setLiveError('实时上下文装配读取失败；保留上次成功快照。')
      })
      .finally(() => {
        if (current) setLiveLoading(false)
      })
    return () => { current = false }
  }, [revision, liveReload])

  return (
    <section className="debug-context-workbench space-y-3.5" data-testid="debug-evidence-context">
      <div className="space-y-3.5" data-testid="debug-context-live">
        {liveError && (
          <div className="debug-context-state" role="alert">
            <p>{liveError}</p>
            <ActionButton onClick={() => setLiveReload((v) => v + 1)}>重试读取</ActionButton>
          </div>
        )}
        {liveLoading && !liveSnapshot && (
          <p className="debug-context-state" role="status">正在编译当前 System Prompt…</p>
        )}
        {liveSnapshot && (() => {
          const totalChars = liveSnapshot.modules.reduce((sum, mod) => sum + mod.content.length, 0)
          const activeLayers = (['stable', 'session', 'runtime'] as const)
            .map((layer) => ({
              layer,
              chars: liveSnapshot.modules
                .filter((mod) => mod.stability === layer)
                .reduce((sum, mod) => sum + mod.content.length, 0),
              meta: STABILITY_META[layer],
            }))
            .filter((item) => item.chars > 0)
          const layerPcts = allocateRoundedPercentages(activeLayers.map((item) => item.chars))
          const layerStats = activeLayers.map((item, idx) => ({
            ...item,
            pct: layerPcts[idx],
            tokens: Math.ceil(item.chars / 3.5),
          }))

          const assetByKey = new Map(liveSnapshot.assets.map((asset) => [asset.key, asset]))

          const toggleModule = (id: string) => {
            setExpandedModules((prev) => {
              const next = new Set(prev)
              if (next.has(id)) next.delete(id)
              else next.add(id)
              return next
            })
          }

          return (
            <>
              {/* 单张总览白卡：主角、总量、复制全文 + 严格合计 100% 的三层占比条 */}
              <SurfaceCard padding="none" className="px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px]">
                    <span>
                      当前主角：
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {liveSnapshot.persona.name || liveSnapshot.persona.id || '未设定'}
                      </strong>
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>·</span>
                    <span className="tabular-nums text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                      {liveSnapshot.charCount.toLocaleString()} 字 · 约 {liveSnapshot.estimatedTokens.toLocaleString()} Token
                    </span>
                  </div>
                  <ActionButton
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard?.writeText(liveSnapshot.full).then(() => {
                        setLiveCopied(true)
                        window.setTimeout(() => setLiveCopied(false), 1500)
                      })
                    }}
                    className="gap-1.5"
                  >
                    {liveCopied ? <Check size={13} /> : <Copy size={13} />}
                    {liveCopied ? '已复制全文' : '复制 System Prompt'}
                  </ActionButton>
                </div>

                {liveSnapshot.modules.length > 0 && (
                  <div className="mt-3.5 space-y-2">
                    <div
                      className="flex h-2 w-full overflow-hidden rounded-full"
                      style={{ background: 'var(--bg-tertiary)' }}
                      aria-label="Prompt 层级占比条"
                    >
                      {liveSnapshot.modules.map((mod) => {
                        const pct = totalChars > 0 ? (mod.content.length / totalChars) * 100 : 0
                        if (pct <= 0) return null
                        const meta = STABILITY_META[mod.stability]
                        return (
                          <div
                            key={mod.id}
                            title={`${formatModuleLabel(mod.id)} (${mod.id}): ${mod.content.length.toLocaleString()} 字 (${Math.round(pct)}%)`}
                            style={{ width: `${pct}%`, background: meta?.color ?? 'var(--accent-fg)' }}
                          />
                        )
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                      {layerStats.map(({ layer, pct, tokens, meta }) => (
                        <span key={layer} className="inline-flex items-center gap-1.5" title={meta.hint}>
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: meta.color }} aria-hidden="true" />
                          <span style={{ color: 'var(--text-secondary)' }}>{meta.label}</span>
                          <span className="tabular-nums">{pct}% (~{tokens}t)</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </SurfaceCard>

              {/* 模块列表：中文主名 + 低对比英文 ID + 层级徽章 + 右侧字数/Token/占比 */}
              <div className="space-y-2">
                {liveSnapshot.modules.map((mod) => {
                  const stability = STABILITY_META[mod.stability] ?? {
                    label: mod.stability,
                    tone: 'neutral' as const,
                    color: 'var(--text-muted)',
                    hint: '',
                  }
                  const isOpen = expandedModules.has(mod.id)
                  const estTokens = Math.ceil(mod.content.length / 3.5)
                  const pct = totalChars > 0 ? Math.round((mod.content.length / totalChars) * 100) : 0
                  const zhTitle = formatModuleLabel(mod.id)
                  return (
                    <SurfaceCard key={mod.id} padding="none">
                      <ActionButton
                        variant="plain"
                        aria-expanded={isOpen}
                        onClick={() => toggleModule(mod.id)}
                        className="flex !h-auto !min-h-[44px] w-full items-center !justify-between gap-3 !border-0 px-4 py-2.5 text-left"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {isOpen
                            ? <ChevronDown size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                            : <ChevronRight size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />}
                          <span className="shrink-0 text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
                            {zhTitle}
                          </span>
                          {zhTitle !== mod.id && (
                            <span className="truncate tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
                              {mod.id}
                            </span>
                          )}
                          <Badge tone={stability.tone}>{stability.label}</Badge>
                        </span>
                        <span className="shrink-0 whitespace-nowrap tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
                          {mod.content.length.toLocaleString()} 字 · ~{estTokens}t · {pct}%
                        </span>
                      </ActionButton>
                      {isOpen && (() => {
                        const modAssets = (mod.assetKeys ?? [])
                          .map((key) => assetByKey.get(key))
                          .filter((item): item is NonNullable<typeof item> => Boolean(item))
                        return (
                          <div>
                            <div className="mx-4 border-t" style={{ borderColor: 'var(--border-subtle)' }} aria-hidden="true" />
                            <div className="px-4 py-3.5">
                              <pre
                                className="w-full whitespace-pre-wrap break-words text-[13px] leading-relaxed"
                                style={{ fontFamily: 'var(--font-ui)', color: 'var(--text-primary)' }}
                              >
                                {mod.content || '（空模块）'}
                              </pre>
                            </div>
                            {modAssets.length > 0 && (
                              <div className="px-4 pb-3">
                                <div className="border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                                  <div className="mb-1.5 text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
                                    来源文件
                                  </div>
                                  <div className="divide-y divide-[var(--border-subtle)]">
                                    {modAssets.map((asset) => {
                                      const copyKey = `${mod.id}:${asset.key}`
                                      const isCopied = copiedSource === copyKey
                                      return (
                                        <div key={asset.key} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-[12px]">
                                          <div className="min-w-0 flex-1">
                                            <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                                              {asset.purpose || asset.key}
                                            </span>
                                            <span className="ml-2 break-all font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                                              {asset.source}
                                            </span>
                                          </div>
                                          <div className="flex shrink-0 items-center gap-1">
                                            <ActionButton
                                              type="button"
                                              variant="plain"
                                              size="sm"
                                              onClick={() => {
                                                void navigator.clipboard?.writeText(asset.source).then(() => {
                                                  setCopiedSource(copyKey)
                                                  window.setTimeout(() => setCopiedSource((prev) => (prev === copyKey ? '' : prev)), 1500)
                                                })
                                              }}
                                              className="!min-h-0 gap-1 !border-0 px-1.5 py-0.5 text-[11.5px]"
                                              style={{ color: isCopied ? 'var(--success)' : 'var(--text-muted)' }}
                                            >
                                              {isCopied ? <Check size={11} /> : <Copy size={11} />}
                                              <span>{isCopied ? '已复制' : '复制路径'}</span>
                                            </ActionButton>
                                            {onAsset && (
                                              <ActionButton
                                                type="button"
                                                variant="plain"
                                                size="sm"
                                                onClick={() => onAsset(asset.key)}
                                                className="!min-h-0 gap-0.5 !border-0 px-1.5 py-0.5 text-[11.5px]"
                                              >
                                                <span>定位资产</span>
                                                <ArrowUpRight size={11} />
                                              </ActionButton>
                                            )}
                                          </div>
                                        </div>
                                      )
                                    })}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })()}
                    </SurfaceCard>
                  )
                })}
              </div>
            </>
          )
        })()}
      </div>
    </section>
  )
}
