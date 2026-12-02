/**
 * 右坞审阅：本会话 Agent 写过的文件列表 + unified diff / 现状
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Eraser, GitCompare, MessageSquareShare, RefreshCw } from 'lucide-react'
import { ResizeHandle } from '../../shell/ResizeHandle'
import { DiffViewer, DiffViewControls, type DiffViewMode } from '../../foundation/DiffViewer'
import { EmptyState } from '../../foundation/EmptyState'
import { ErrorState } from '../../foundation/ErrorState'
import { IconButton } from '../../foundation/IconButton'
import { ActionButton } from '../../foundation/ActionButton'
import { SelectField } from '../../foundation/SelectField'
import { WorkspaceSubtoolbar } from '../../foundation/WorkspaceSubtoolbar'
import { LAYOUT_BOUNDS, LAYOUT_KEYS, usePersistedNumber } from '../../../shared/panel-layout'
import { LAYOUT_CLASSES } from '../../../shared/content-layout'
import type { WorkspaceChatFocus } from '../../../shared/types'

export interface ReviewPanelPreviewFile {
  path: string
  toolName: string
  updatedAt: number
  before: string
  after: string
  unified: string
  language: string
  additions?: number
  deletions?: number
}

export interface ReviewPanelPreviewData {
  files: readonly ReviewPanelPreviewFile[]
  initialMode?: DiffViewMode
  fileSelector?: 'list' | 'select'
}

type ChangeItem = {
  path: string
  toolName: string
  updatedAt: number
  hasBefore: boolean
  beforeTruncated?: boolean
}

interface ReviewPanelProps {
  sessionId: string | null
  /** Playground / 测试专用只读样张；存在时完全跳过 session IPC。 */
  previewData?: ReviewPanelPreviewData
  onContextChange?: (focus: WorkspaceChatFocus | undefined) => void
  onTakeToChat?: (opts: { text: string }) => void
}

export function ReviewPanel({ sessionId, previewData, onContextChange, onTakeToChat }: ReviewPanelProps) {
  const initialPreview = previewData?.files[0] ?? null
  const [items, setItems] = useState<ChangeItem[]>(() =>
    previewData
      ? previewData.files.map((file) => ({
          path: file.path,
          toolName: file.toolName,
          updatedAt: file.updatedAt,
          hasBefore: file.before != null,
        }))
      : [],
  )
  const [selected, setSelected] = useState<string | null>(() => initialPreview?.path ?? null)
  const [diffText, setDiffText] = useState<string | null>(() => initialPreview?.unified ?? null)
  const [language, setLanguage] = useState(() => initialPreview?.language ?? 'diff')
  const [beforeText, setBeforeText] = useState<string | null>(() => initialPreview?.before ?? null)
  const [afterText, setAfterText] = useState<string | null>(() => initialPreview?.after ?? null)
  const [viewMode, setViewMode] = useState<DiffViewMode>(() => previewData?.initialMode ?? 'unified')
  const [loadingDiff, setLoadingDiff] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestRef = useRef(0)
  const listRequestRef = useRef(0)
  const [listRatio, setListRatio] = usePersistedNumber(
    LAYOUT_KEYS.reviewListRatio,
    LAYOUT_BOUNDS.reviewListRatio.fallback,
    LAYOUT_BOUNDS.reviewListRatio,
  )
  const splitRef = useRef<HTMLDivElement>(null)

  const reload = useCallback(async () => {
    if (previewData) {
      setError(null)
      setLoadingDiff(false)
      setItems(previewData.files.map((file) => ({
        path: file.path,
        toolName: file.toolName,
        updatedAt: file.updatedAt,
        hasBefore: file.before != null,
      })))
      const first = previewData.files[0]
      setSelected(first?.path ?? null)
      setDiffText(first?.unified ?? null)
      setBeforeText(first?.before ?? null)
      setAfterText(first?.after ?? null)
      setLanguage(first?.language ?? 'diff')
      if (previewData.initialMode) setViewMode(previewData.initialMode)
      return
    }
    if (!sessionId || !window.electronAPI?.session.listFileChanges) {
      setItems([])
      return
    }
    const request = ++listRequestRef.current
    setError(null)
    try {
      const list = await window.electronAPI.session.listFileChanges(sessionId)
      if (request === listRequestRef.current) setItems(list)
    } catch {
      if (request === listRequestRef.current) setError('无法读取本会话的文件变更，请重试')
    }
  }, [previewData, sessionId])

  useEffect(() => { void reload() }, [reload])

  useEffect(() => {
    if (previewData || !sessionId || !window.electronAPI?.session.onFileChange) return
    return window.electronAPI.session.onFileChange((payload) => {
      if (payload.sessionId !== sessionId) return
      void reload()
    })
  }, [previewData, sessionId, reload])

  // 背景：审阅请求可能失败、被清空或在切换文件后迟到；只有当前可见且成功的 diff 才能进入侧聊。
  // 设计意图：从渲染状态派生上下文，而不是让异步回调直接写入外部状态，避免旧响应绕过当前选择。
  // 关键约束：loading、error、未加载内容和无选中项必须清除焦点；成功的空稿仍是有效审阅。
  useEffect(() => {
    if (!selected || loadingDiff || error || diffText == null) {
      onContextChange?.(undefined)
      return
    }
    onContextChange?.({ kind: 'review', path: selected, content: diffText.slice(0, 12_000) })
  }, [diffText, error, loadingDiff, onContextChange, selected])

  useEffect(() => () => {
    requestRef.current += 1
    listRequestRef.current += 1
  }, [])

  const openDiff = async (filePath: string) => {
    if (previewData) {
      const file = previewData.files.find((item) => item.path === filePath)
      if (!file) return
      setSelected(file.path)
      setLoadingDiff(false)
      setError(null)
      setDiffText(file.unified)
      setBeforeText(file.before)
      setAfterText(file.after)
      setLanguage(file.language)
      return
    }
    if (!sessionId) return
    const request = ++requestRef.current
    setSelected(filePath)
    setLoadingDiff(true)
    setError(null)
    setDiffText(null)
    setBeforeText(null)
    setAfterText(null)
    try {
      const r = await window.electronAPI?.session.getFileChangeDiff(sessionId, filePath)
      if (request !== requestRef.current) return
      if (!r || r.error) {
        setError(r?.error || '无法加载')
      } else {
        setDiffText(r.diff || r.after || '')
        setBeforeText(r.before ?? null)
        setAfterText(r.after ?? null)
        setLanguage(r.diff ? 'diff' : 'text')
      }
    } catch {
      if (request === requestRef.current) setError('读取文件变更失败，请重试')
    } finally {
      if (request === requestRef.current) setLoadingDiff(false)
    }
  }

  const clearAll = async () => {
    if (previewData) {
      setItems([])
      setSelected(null)
      setDiffText(null)
      setBeforeText(null)
      setAfterText(null)
      return
    }
    if (!sessionId) return
    try {
      await window.electronAPI?.session.clearFileChanges(sessionId)
      // 清空成功才丢弃当前内容；同时失效在清空期间发出的读取，防止列表或 diff 被迟到结果复活。
      ++requestRef.current
      ++listRequestRef.current
      setLoadingDiff(false)
      setError(null)
      setItems([])
      setSelected(null)
      setDiffText(null)
      setBeforeText(null)
      setAfterText(null)
    } catch {
      setError('清空文件变更失败，请重试')
    }
  }

  if (!sessionId && !previewData) {
    return (
      <div className="workspace-surface-paper flex h-full flex-col">
        <EmptyState
          variant="minimal"
          icon={<GitCompare size={18} />}
          title="无活跃会话"
          description="开始会话并修改文件后，变更会显示在这里"
        />
      </div>
    )
  }

  const activePreviewFile = previewData?.files.find((file) => file.path === selected) ?? null
  const useCompactHeader = previewData?.fileSelector === 'select'

  return (
    <div className="workspace-surface-paper flex h-full min-h-0 flex-col">
      {useCompactHeader && previewData && previewData.files.length > 0 ? (
        <WorkspaceSubtoolbar
          leading={
            <>
              <DiffViewControls mode={viewMode} canSplit={beforeText != null && afterText != null} onChange={setViewMode} />
              {previewData.files.length > 1 ? (
                <SelectField
                  aria-label="审阅文件"
                  value={selected ?? ''}
                  onChange={(event) => { void openDiff(event.target.value) }}
                  className="h-7 min-w-0 max-w-[11rem] px-2 text-[12px]"
                >
                  {previewData.files.map((file) => (
                    <option key={file.path} value={file.path}>
                      {file.path.replace(/\\/g, '/').split('/').pop() || file.path}
                    </option>
                  ))}
                </SelectField>
              ) : (
                <span className="truncate text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                  {(selected ?? '').replace(/\\/g, '/').split('/').pop() || selected}
                </span>
              )}
            </>
          }
          trailing={
            (activePreviewFile?.additions != null || activePreviewFile?.deletions != null) ? (
              <div className="flex shrink-0 items-center gap-1.5 text-[11px]">
                {activePreviewFile?.additions != null && (
                  <span style={{ color: 'var(--success)' }}>+{activePreviewFile.additions}</span>
                )}
                {activePreviewFile?.deletions != null && (
                  <span style={{ color: 'var(--danger)' }}>−{activePreviewFile.deletions}</span>
                )}
              </div>
            ) : undefined
          }
        />
      ) : (
        <WorkspaceSubtoolbar
          leading={
            <>
              <DiffViewControls mode={viewMode} canSplit={beforeText != null && afterText != null} onChange={setViewMode} />
              <span className="flex items-center gap-1.5 text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                <span>本会话改动</span><span className="rounded-full px-1.5 py-0.5 text-[10.5px] font-normal" style={{ background: 'var(--bg-tertiary)', color: 'var(--text-muted)' }}>{items.length}</span>
              </span>
            </>
          }
          trailing={
            (!previewData || (selected && onTakeToChat)) ? (
              <>
                {!previewData && (
                  <>
                    <IconButton label="刷新" size={24} style={{ color: 'var(--text-muted)' }} onClick={() => { void reload() }}>
                      <RefreshCw size={12} />
                    </IconButton>
                    <IconButton label="清空列表" size={24} style={{ color: 'var(--text-muted)' }} onClick={() => { void clearAll() }}>
                      <Eraser size={12} />
                    </IconButton>
                  </>
                )}
                {selected && onTakeToChat && (
                  <IconButton
                    label="和TA聊聊改动"
                    size={24}
                    style={{ color: 'var(--accent-fg)' }}
                    onClick={() => {
                      const name = selected.replace(/\\/g, '/').split('/').pop() || selected
                      onTakeToChat({ text: `帮我看看当前改动：${name}` })
                    }}
                  >
                    <MessageSquareShare size={12} />
                  </IconButton>
                )}
              </>
            ) : undefined
          }
        />
      )}

      {items.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col p-3">
          {error ? (
            <ErrorState
              className="m-auto w-full max-w-md"
              title="无法读取文件变更"
              description={error}
              action={<ActionButton tone="accent" onClick={() => { void reload() }}>重新读取</ActionButton>}
            />
          ) : (
            <EmptyState
              variant="minimal"
              icon={<GitCompare size={18} />}
              title="没有文件变更"
              description="Agent 写入 / 编辑文件后，会显示在这里"
            />
          )}
        </div>
      ) : (
        <div ref={splitRef} className="flex min-h-0 flex-1 flex-col">
          {!useCompactHeader && (
            <>
              <div
                className="shrink-0 space-y-0.5 overflow-auto border-b p-1.5 scrollbar-hover"
                style={{ borderColor: 'var(--border-subtle)', height: `${Math.round(listRatio * 100)}%` }}
              >
                {items.map((it) => {
                  const name = it.path.replace(/\\/g, '/').split('/').pop() || it.path
                  const active = selected === it.path
                  return (
                    <ActionButton
                      key={it.path}
                      className="w-full flex-col items-stretch gap-0.5 rounded-md border-0 px-2.5 py-2 text-left text-[12px] hover:bg-[var(--hover-overlay)]"
                      style={{
                        background: active ? 'var(--accent-subtle)' : undefined,
                        color: 'var(--text-primary)',
                      }}
                      onClick={() => { void openDiff(it.path) }}
                      title={it.path}
                    >
                      <span className="truncate font-medium">{name}</span>
                      <span className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {it.toolName} · {new Date(it.updatedAt).toLocaleTimeString()}
                        {!it.hasBefore ? ' · 新文件/无旧稿' : ''}
                      </span>
                    </ActionButton>
                  )
                })}
              </div>
              <ResizeHandle
                orientation="horizontal"
                title="拖动调整列表 / diff 高度"
                onDelta={(dy) => {
                  const h = splitRef.current?.clientHeight || 0
                  if (h <= 0) return
                  setListRatio((r) => r + dy / h)
                }}
              />
            </>
          )}
          <div className={`min-h-0 flex-1 overflow-auto scrollbar-hover ${LAYOUT_CLASSES.gutter} py-3.5 select-text`} data-testid="workspace-diff">
            {loadingDiff && (
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>加载中…</p>
            )}
            {error && (
              <ErrorState title="读取失败" description={error} />
            )}
            {diffText != null && !loadingDiff && <DiffViewer unified={diffText} unifiedLanguage={language} before={beforeText} after={afterText} mode={viewMode} />}
            {!selected && !loadingDiff && (
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>选择文件查看 diff</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
