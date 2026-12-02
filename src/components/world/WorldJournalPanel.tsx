import { useCallback, useEffect, useRef, useState } from 'react'
import { Trash2, MessageSquareShare, ArrowLeft, Smile, Sun, Heart, CloudRain, type LucideIcon } from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import { IconButton } from '../foundation/IconButton'
import { Badge } from '../foundation/Badge'
import { ConfirmPanel } from '../foundation/ConfirmPanel'
import { EmptyState } from '../foundation/EmptyState'
import { ErrorState } from '../foundation/ErrorState'
import { contentGutterStyle } from '../../shared/content-layout'
import { readWorldPanelCache, writeWorldPanelCache } from '../../shared/world-panel-cache'
import type { CompanionInnerThoughtRecord } from '../../shared/types'

interface WorldJournalPanelProps {
  roleId?: string
  onTakeToChat?: (opts: { text: string }) => void
  refreshToken?: number
  onLoadingChange?: (loading: boolean) => void
  /**
   * Playground 离线样张注入数据：提供时完全跳过主进程 IPC 查询与广播订阅，
   * 并在内存中响应增删改与筛选，用于无真实后端的纯前端设计审查。
   */
  previewThoughts?: CompanionInnerThoughtRecord[]
  previewReadError?: string
  onPreviewRetry?: () => void
  /** 日记册样式先显示封面摘要，再进入信件式正文阅读。 */
  presentation?: 'stream' | 'shelf'
}

function formatDate(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(timestamp)
  } catch {
    return new Date(timestamp).toLocaleString()
  }
}

function moodIconFor(mood: string): LucideIcon {
  if (/[热血兴奋开心雀跃来劲明亮期待]/u.test(mood)) return Sun
  if (/[平静安宁安详温暖安心信赖]/u.test(mood)) return Heart
  if (/[疲惫困倦低落迷茫]/u.test(mood)) return CloudRain
  return Smile
}

function MoodIcon({ mood, size }: { mood: string; size: number }) {
  const Icon = moodIconFor(mood)
  return <Icon size={size} />
}

export function WorldJournalPanel({
  roleId = 'luffy',
  onTakeToChat,
  refreshToken = 0,
  onLoadingChange,
  previewThoughts,
  previewReadError,
  onPreviewRetry,
  presentation = 'shelf',
}: WorldJournalPanelProps) {
  const cachedThoughts = previewThoughts === undefined ? readWorldPanelCache<CompanionInnerThoughtRecord[]>('journal', roleId) : null
  const [thoughts, setThoughts] = useState<CompanionInnerThoughtRecord[]>(() => previewThoughts ?? cachedThoughts ?? [])
  const hasCachedRef = useRef(cachedThoughts !== null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [selectedThoughtId, setSelectedThoughtId] = useState<string | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  // 同步 Playground 样张输入
  useEffect(() => {
    if (previewThoughts !== undefined) {
      setThoughts(previewThoughts)
    }
  }, [previewThoughts])

  const loadThoughts = useCallback(async (opts?: { silent?: boolean }) => {
    if (previewThoughts !== undefined) return
    if (!window.electronAPI?.companion?.listInnerThoughts) return
    const silent = Boolean(opts?.silent && hasCachedRef.current)
    if (!silent) {
      setLoading(true)
      onLoadingChange?.(true)
    }
    setLoadError('')
    try {
      const records = await window.electronAPI.companion.listInnerThoughts(roleId)
      writeWorldPanelCache('journal', roleId, records)
      hasCachedRef.current = true
      setThoughts(records)
    } catch (err) {
      if (!silent) setLoadError('日记读取失败，请重试。')
      console.warn('Failed to load inner thoughts:', err)
    } finally {
      if (!silent) {
        setLoading(false)
        onLoadingChange?.(false)
      }
    }
  }, [previewThoughts, roleId, onLoadingChange])

  const lastRefreshToken = useRef(refreshToken)
  useEffect(() => {
    const isManualRefresh = refreshToken !== lastRefreshToken.current
    lastRefreshToken.current = refreshToken
    void loadThoughts({ silent: !isManualRefresh && hasCachedRef.current })
  }, [loadThoughts, refreshToken])

  // 监听新独白实时广播（仅在真实 Electron 环境下激活）
  useEffect(() => {
    if (previewThoughts !== undefined) return
    if (!window.electronAPI?.companion?.onInnerThoughtCreated) return
    const unsubscribe = window.electronAPI.companion.onInnerThoughtCreated((newThought) => {
      if (newThought.roleId === roleId) {
        setThoughts((prev) => {
          const next = [newThought, ...prev.filter((t) => t.id !== newThought.id)]
          writeWorldPanelCache('journal', roleId, next)
          return next
        })
      }
    })
    const unsubNightly = window.electronAPI.companion.onNightlyReflectionCreated?.((newThought) => {
      if (newThought.roleId === roleId) {
        setThoughts((prev) => {
          const next = [newThought, ...prev.filter((t) => t.id !== newThought.id)]
          writeWorldPanelCache('journal', roleId, next)
          return next
        })
      }
    })
    return () => {
      unsubscribe()
      unsubNightly?.()
    }
  }, [previewThoughts, roleId])

  const handleDelete = async (id: string) => {
    if (deleting) return
    if (previewThoughts !== undefined) {
      setThoughts((prev) => prev.filter((t) => t.id !== id))
      setSelectedThoughtId((current) => current === id ? null : current)
      setPendingDeleteId(null)
      return
    }
    if (!window.electronAPI?.companion?.deleteInnerThought) return
    setDeleting(true)
    try {
      await window.electronAPI.companion.deleteInnerThought(id)
      setThoughts((prev) => {
        const next = prev.filter((t) => t.id !== id)
        writeWorldPanelCache('journal', roleId, next)
        return next
      })
      setSelectedThoughtId((current) => current === id ? null : current)
      setPendingDeleteId(null)
    } catch (err) {
      console.warn('Failed to delete inner thought:', err)
    } finally {
      setDeleting(false)
    }
  }

  const selectedThought = thoughts.find((thought) => thought.id === selectedThoughtId) ?? null

  return (
    <div
      className="flex min-h-0 flex-1 flex-col py-3"
      style={contentGutterStyle()}
      data-testid="world-journal-panel"
      data-world-content="journal"
    >
      {/* 详情页保留返回入口，列表页直接进入日记册内容。 */}
      {selectedThought && (
        <div className="mx-auto mb-3 w-full max-w-3xl space-y-3 border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ActionButton variant="plain" tone="neutral" onClick={() => { setSelectedThoughtId(null); setPendingDeleteId(null) }} aria-label="返回日记册">
              <ArrowLeft size={14} className="mr-1" />
              返回日记册
            </ActionButton>
            <IconButton size={24} label="删除记录" onClick={() => setPendingDeleteId(selectedThought.id)} style={{ color: 'var(--text-muted)' }}>
              <Trash2 size={13} />
            </IconButton>
          </div>
          {pendingDeleteId === selectedThought.id && (
            <ConfirmPanel
              title={`删除日记《${selectedThought.title}》？`}
              description="删除后无法恢复这篇日记内容，不影响已沉淀的长期记忆。"
              confirmLabel="确认删除"
              busy={deleting}
              onConfirm={() => void handleDelete(selectedThought.id)}
              onCancel={() => setPendingDeleteId(null)}
            />
          )}
        </div>
      )}

      {/* 日记册或信件详情。列表层只保留封面摘要，正文在详情层阅读。 */}
      {previewReadError || loadError ? (
        <ErrorState
          title="日记暂时无法读取"
          description={previewReadError ?? loadError}
          action={<ActionButton size="sm" variant="plain" tone="accent" onClick={previewReadError ? onPreviewRetry : () => { void loadThoughts() }}>重新加载</ActionButton>}
          className="flex-1"
        />
      ) : selectedThought ? (
        <article className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-4" data-testid={`journal-detail-${selectedThought.id}`}>
          <div className="w-full rounded-[var(--radius-card)] border p-6 sm:p-8" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
            <h3 className="font-display text-xl font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>{selectedThought.title}</h3>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <span>{formatDate(selectedThought.createdAt)}</span>
              {selectedThought.location && <span>· {selectedThought.location}</span>}
              {selectedThought.mood && (
                <span role="img" aria-label={`心情：${selectedThought.mood}`} title={`心情：${selectedThought.mood}`} style={{ color: 'var(--accent-fg)' }}>
                  <MoodIcon mood={selectedThought.mood} size={14} />
                </span>
              )}
            </div>
            <p className="mt-5 whitespace-pre-wrap font-display text-[15px] leading-8" style={{ color: 'var(--text-primary)' }}>{selectedThought.content}</p>
            {selectedThought.epiphany && (
              <div className="mt-6 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }} data-testid={`journal-epiphany-${selectedThought.id}`}>
                <p className="text-[11px] font-semibold" style={{ color: 'var(--accent-fg)' }}>写在页边的一句领悟</p>
                <p className="mt-2 font-display text-[14px] italic leading-7" style={{ color: 'var(--text-secondary)' }}>“{selectedThought.epiphany}”</p>
              </div>
            )}
            {onTakeToChat && (
              <div className="mt-8 flex justify-end border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
                <ActionButton size="sm" variant="plain" tone="neutral" onClick={() => onTakeToChat({ text: `我读了你写的日记《${selectedThought.title}》，想和你聊聊这页内容。` })}>
                  <MessageSquareShare size={12} className="mr-1" />与TA聊聊
                </ActionButton>
              </div>
            )}
          </div>
        </article>
      ) : thoughts.length === 0 ? (
        <EmptyState
          centerWithoutAction
          title="还没有日记"
          description="独处、回忆或整理心情时，伙伴会在这里写下日记。"
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="journal-shelf">
          {thoughts.map((thought) => (
            <button key={thought.id} type="button" className="group flex flex-col gap-2.5 overflow-hidden rounded-[var(--radius-card)] border p-4 text-left transition-colors hover:bg-[var(--hover-overlay)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-fg)]" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }} onClick={() => setSelectedThoughtId(thought.id)} aria-label={`打开日记：${thought.title}`} data-testid={`journal-entry-${thought.id}`}>
              <span className="flex flex-col gap-2">
                <span className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <span className="flex items-center gap-1.5">
                    <span>{formatDate(thought.createdAt)}</span>
                    {thought.thoughtType === 'nightly_reflection' && (
                      <Badge tone="accent">深夜反思</Badge>
                    )}
                  </span>
                  {thought.mood && (
                    <span role="img" aria-label={`心情：${thought.mood}`} title={`心情：${thought.mood}`} style={{ color: 'var(--accent-fg)' }}>
                      <MoodIcon mood={thought.mood} size={13} />
                    </span>
                  )}
                </span>
                <span className="font-display text-base font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>{thought.title}</span>
              </span>
              <span className="flex flex-1 flex-col">
                <span className="line-clamp-3 text-[12px] leading-6" style={{ color: 'var(--text-secondary)' }}>{thought.content}</span>
              </span>
            </button>
          ))}
        </div>
      )}    </div>
  )
}
