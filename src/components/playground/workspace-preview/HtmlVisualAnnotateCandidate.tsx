import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { BoxSelect, Crosshair, Eye, RefreshCw, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { ActionButton } from '../../foundation/ActionButton'
import { Badge } from '../../foundation/Badge'
import { IconButton } from '../../foundation/IconButton'
import { SegmentedControl } from '../../foundation/SegmentedControl'
import { TextField } from '../../foundation/TextField'
import { WorkspaceSubtoolbar } from '../../foundation/WorkspaceSubtoolbar'
import { AnnotationBar } from '../../chat/right-dock/preview/AnnotationBar'
import type { AnnotationQueueItem } from '../../chat/right-dock/preview/annotation-format'
import {
  buildVisualAnnotateSrcDoc,
  diffElementAdjustments,
  formatAdjustedElementAnnotation,
  formatRegionAnnotation,
  MSG_APPLY_ADJUST,
  MSG_RESET_ADJUST,
  parseVisualAnnotateMessage,
  validateLocalPreviewUrl,
  type HtmlElementStyleSnapshot,
  type HtmlRegionSelection,
  type HtmlVisualPickedElement,
  type VisualAnnotateMode,
} from './visual-annotation-format'

interface HtmlVisualAnnotateCandidateProps {
  /** 来源标识（文件路径或本地预览 URL） */
  sourceLabel: string
  htmlContent: string
  /** 是否展示受控本地浏览器地址栏（Batch B 浏览器批注模式） */
  showAddressBar?: boolean
  initialAddress?: string
  defaultMode?: VisualAnnotateMode
  onSendToChat?: (text: string) => void
  onQueueAnnotation?: (item: Omit<AnnotationQueueItem, 'id' | 'createdAt'>) => void
}

/**
 * 背景：Batch B P0（Playground 隔离候选），验证对标 Codex 浏览器的三项升级：
 * 1) 浏览 / 选元素 / 框选区域 三态交互；
 * 2) Adjust 所见即所得样式临时试调（输出 before → after styleDiff，不改源文件）；
 * 3) 受控本地开发预览（仅限 localhost 隔离样张与显式安全标识）。
 * 设计意图：复用正式 AnnotationBar 与 Foundation 控件，严格保持 sandbox="allow-scripts" 且通过随机 token 双向通信。
 * 关键约束：P0 阶段不修改正式 HtmlAnnotatePreview 或 BrowserPanel；经用户验收确认后再回流 P1。
 */
export function HtmlVisualAnnotateCandidate({
  sourceLabel,
  htmlContent,
  showAddressBar = false,
  initialAddress = 'http://localhost:5173/',
  defaultMode = 'element',
  onSendToChat,
  onQueueAnnotation,
}: HtmlVisualAnnotateCandidateProps) {
  const [mode, setMode] = useState<VisualAnnotateMode>(defaultMode)
  const [address, setAddress] = useState(initialAddress)
  const [addressDraft, setAddressDraft] = useState(initialAddress)
  const [addressError, setAddressError] = useState('')
  const [revision, setRevision] = useState(0)

  const [pickedElement, setPickedElement] = useState<HtmlVisualPickedElement | null>(null)
  const [pickedRegion, setPickedRegion] = useState<HtmlRegionSelection | null>(null)
  const [adjustOpen, setAdjustOpen] = useState(false)
  const [styleDraft, setStyleDraft] = useState<HtmlElementStyleSnapshot | null>(null)

  const iframeRef = useRef<HTMLIFrameElement>(null)
  const channelToken = useMemo(
    () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `va-${Math.random().toString(36).slice(2)}`),
    [sourceLabel, revision],
  )

  useEffect(() => {
    setPickedElement(null)
    setPickedRegion(null)
    setStyleDraft(null)
    setAdjustOpen(false)
  }, [sourceLabel, mode, revision])

  useEffect(() => {
    if (mode === 'browse') return
    const handleMessage = (event: MessageEvent) => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return
      const parsed = parseVisualAnnotateMessage(event.data, channelToken)
      if (!parsed) return
      if (parsed.kind === 'element') {
        setPickedElement(parsed.element)
        setPickedRegion(null)
        setStyleDraft({ ...parsed.element.styles })
      } else {
        setPickedRegion(parsed.region)
        setPickedElement(null)
        setStyleDraft(null)
        setAdjustOpen(false)
      }
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [mode, channelToken])

  const srcDoc = useMemo(
    () => buildVisualAnnotateSrcDoc(htmlContent, mode, channelToken),
    [htmlContent, mode, channelToken],
  )

  const adjustments = useMemo(() => {
    if (!pickedElement || !styleDraft) return []
    return diffElementAdjustments(pickedElement.styles, styleDraft)
  }, [pickedElement, styleDraft])

  const applyDraftToIframe = (nextDraft: HtmlElementStyleSnapshot) => {
    setStyleDraft(nextDraft)
    iframeRef.current?.contentWindow?.postMessage(
      { type: MSG_APPLY_ADJUST, token: channelToken, payload: nextDraft },
      '*',
    )
  }

  const resetAdjust = () => {
    if (!pickedElement) return
    setStyleDraft({ ...pickedElement.styles })
    iframeRef.current?.contentWindow?.postMessage(
      { type: MSG_RESET_ADJUST, token: channelToken },
      '*',
    )
  }

  const handleNavigate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const check = validateLocalPreviewUrl(addressDraft)
    if (!check.ok) {
      setAddressError(check.error)
      return
    }
    if (!check.isLocalhost) {
      setAddressError('当前受控预览仅开放 localhost / 127.0.0.1 本地开发地址（隔离样张不连外网）')
      return
    }
    setAddress(check.url)
    setAddressDraft(check.url)
    setAddressError('')
    setRevision((v) => v + 1)
  }

  const effectiveSource = showAddressBar ? address : sourceLabel
  const anchorLabel = pickedElement
    ? `${pickedElement.selector}${adjustments.length > 0 ? ` · 试调 ${adjustments.length} 项` : ''}`
    : pickedRegion
      ? `区域 ${pickedRegion.width}×${pickedRegion.height}px`
      : null

  const excerpt = pickedElement
    ? (pickedElement.textSnippet || `<${pickedElement.tagName}>`)
    : pickedRegion
      ? (pickedRegion.coveredElements.length > 0
          ? `覆盖 ${pickedRegion.coveredElements.length} 个元素（如 ${pickedRegion.coveredElements[0].selector}）`
          : `起点 (${pickedRegion.x}, ${pickedRegion.y})`)
      : undefined

  const buildMessage = (comment: string): string | null => {
    if (pickedElement) {
      return formatAdjustedElementAnnotation({
        sourceLabel: effectiveSource,
        element: pickedElement,
        adjustments,
        comment,
      })
    }
    if (pickedRegion) {
      return formatRegionAnnotation({
        sourceLabel: effectiveSource,
        region: pickedRegion,
        comment,
      })
    }
    return null
  }

  const pillButtonStyle = {
    borderColor: 'color-mix(in srgb, var(--border-color) 65%, transparent)',
    background: 'color-mix(in srgb, var(--card-bg) 94%, transparent)',
    color: 'var(--text-secondary)',
  }

  return (
    <div className="workspace-surface-stage flex h-full min-h-0 flex-col" data-testid="html-visual-annotate-candidate">
      {showAddressBar && (
        <form
          className="workspace-subtoolbar flex shrink-0 select-none items-center gap-1.5 px-3"
          onSubmit={handleNavigate}
        >
          <IconButton
            type="submit"
            label="刷新本地预览"
            size={28}
            className="!rounded-full border shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition"
            style={pillButtonStyle}
          >
            <RefreshCw size={14} />
          </IconButton>
          <div
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-full border px-3 py-1 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition focus-within:border-[var(--accent)]"
            style={{
              borderColor: addressError
                ? 'color-mix(in srgb, var(--danger) 60%, var(--border-color))'
                : 'color-mix(in srgb, var(--border-color) 65%, transparent)',
              background: 'color-mix(in srgb, var(--card-bg) 96%, transparent)',
            }}
          >
            <Badge tone="accent">本地</Badge>
            <TextField
              appearance="embedded"
              aria-label="本地预览地址"
              value={addressDraft}
              className="min-w-0 flex-1 font-mono text-[11px]"
              onChange={(event: ChangeEvent<HTMLInputElement>) => setAddressDraft(event.target.value)}
            />
          </div>
        </form>
      )}
      {addressError && (
        <p role="alert" className="shrink-0 border-b px-3 py-1.5 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--danger)' }}>
          {addressError}
        </p>
      )}

      <WorkspaceSubtoolbar
        className="px-3"
        leading={
          <>
            <SegmentedControl
              ariaLabel="可视化批注模式"
              value={mode}
              onChange={(id) => setMode(id as VisualAnnotateMode)}
              items={[
                { id: 'browse', label: '浏览', icon: <Eye size={11} /> },
                { id: 'element', label: '选元素', icon: <Crosshair size={11} /> },
                { id: 'region', label: '框选区域', icon: <BoxSelect size={11} /> },
              ]}
            />

            {pickedElement && styleDraft && (
              <ActionButton
                size="sm"
                tone={adjustOpen ? 'accent' : 'neutral'}
                aria-pressed={adjustOpen}
                className="gap-1"
                data-testid="visual-adjust-toggle"
                onClick={() => setAdjustOpen((prev) => !prev)}
              >
                <SlidersHorizontal size={12} />
                试调样式{adjustments.length > 0 ? ` (${adjustments.length})` : ''}
              </ActionButton>
            )}
          </>
        }
        trailing={
          <span className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {mode === 'element'
              ? '点击节点锁定，可展开「试调样式」'
              : mode === 'region'
                ? '按住鼠标拖拽画框选定视觉区域'
                : '正常交互预览'}
          </span>
        }
      />

      {adjustOpen && pickedElement && styleDraft && (
        <div
          className="shrink-0 space-y-2 border-b px-3 py-2 text-[11px]"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-tertiary)' }}
          data-testid="visual-adjust-panel"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
              临时样式试调（仅预览效果，发送时附带 before → after 参考，不修改源码）
            </span>
            <ActionButton size="sm" tone="neutral" className="gap-1" onClick={resetAdjust}>
              <RotateCcw size={11} />
              重置
            </ActionButton>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>文案</span>
              <TextField
                appearance="outlined"
                aria-label="试调文案"
                value={styleDraft.text}
                className="h-6 rounded-[var(--radius-input)] px-1.5 text-[11px]"
                onChange={(e: ChangeEvent<HTMLInputElement>) => applyDraftToIframe({ ...styleDraft, text: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>字号（如 16px）</span>
              <TextField
                appearance="outlined"
                aria-label="试调字号"
                value={styleDraft.fontSize}
                className="h-6 rounded-[var(--radius-input)] px-1.5 font-mono text-[11px]"
                onChange={(e: ChangeEvent<HTMLInputElement>) => applyDraftToIframe({ ...styleDraft, fontSize: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>内边距（如 10px 18px）</span>
              <TextField
                appearance="outlined"
                aria-label="试调内边距"
                value={styleDraft.padding}
                className="h-6 rounded-[var(--radius-input)] px-1.5 font-mono text-[11px]"
                onChange={(e: ChangeEvent<HTMLInputElement>) => applyDraftToIframe({ ...styleDraft, padding: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>文字色</span>
              <div className="flex items-center gap-1">
                <input
                  type="color"
                  aria-label="选择文字色"
                  value={/^#[0-9a-f]{6}$/i.test(styleDraft.color) ? styleDraft.color : '#1f2937'}
                  className="h-6 w-6 shrink-0 cursor-pointer rounded border p-0"
                  style={{ borderColor: 'var(--border-color)' }}
                  onChange={(e) => applyDraftToIframe({ ...styleDraft, color: e.target.value })}
                />
                <TextField
                  appearance="outlined"
                  aria-label="试调文字色值"
                  value={styleDraft.color}
                  className="h-6 min-w-0 flex-1 rounded-[var(--radius-input)] px-1.5 font-mono text-[11px]"
                  onChange={(e: ChangeEvent<HTMLInputElement>) => applyDraftToIframe({ ...styleDraft, color: e.target.value })}
                />
              </div>
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>背景色</span>
              <div className="flex items-center gap-1">
                <input
                  type="color"
                  aria-label="选择背景色"
                  value={/^#[0-9a-f]{6}$/i.test(styleDraft.backgroundColor) ? styleDraft.backgroundColor : '#ffffff'}
                  className="h-6 w-6 shrink-0 cursor-pointer rounded border p-0"
                  style={{ borderColor: 'var(--border-color)' }}
                  onChange={(e) => applyDraftToIframe({ ...styleDraft, backgroundColor: e.target.value })}
                />
                <TextField
                  appearance="outlined"
                  aria-label="试调背景色值"
                  value={styleDraft.backgroundColor}
                  className="h-6 min-w-0 flex-1 rounded-[var(--radius-input)] px-1.5 font-mono text-[11px]"
                  onChange={(e: ChangeEvent<HTMLInputElement>) => applyDraftToIframe({ ...styleDraft, backgroundColor: e.target.value })}
                />
              </div>
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>圆角（如 12px）</span>
              <TextField
                appearance="outlined"
                aria-label="试调圆角"
                value={styleDraft.borderRadius}
                className="h-6 rounded-[var(--radius-input)] px-1.5 font-mono text-[11px]"
                onChange={(e: ChangeEvent<HTMLInputElement>) => applyDraftToIframe({ ...styleDraft, borderRadius: e.target.value })}
              />
            </label>
          </div>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col px-3 pb-3 pt-1">
        <div className="workspace-surface-paper flex min-h-0 flex-1 flex-col overflow-hidden rounded-[var(--radius-card)] border">
          <iframe
            key={`${mode}-${revision}`}
            ref={iframeRef}
            title={effectiveSource}
            sandbox="allow-scripts"
            srcDoc={srcDoc}
            className="h-full min-h-[220px] w-full flex-1 border-0 bg-white"
            data-testid="html-visual-annotate-iframe"
          />
        </div>
      </div>

      {(onSendToChat || onQueueAnnotation) && (
        <AnnotationBar
          testId="visual-annotation-bar"
          anchorLabel={anchorLabel}
          excerpt={excerpt}
          emptyHint={
            mode === 'element'
              ? '点击页面中的任意元素即可锁定并试调样式'
              : mode === 'region'
                ? '在页面上拖拽画出一个矩形框即可批注该区域'
                : '切换到「选元素」或「框选区域」即可开始可视化批注'
          }
          placeholder="例如：按我试调后的字号和颜色调整这个按钮，并保持窄屏不换行…"
          onClearAnchor={() => {
            setPickedElement(null)
            setPickedRegion(null)
            setStyleDraft(null)
            setAdjustOpen(false)
          }}
          onAddToQueue={onQueueAnnotation ? (comment) => {
            const formatted = buildMessage(comment)
            if (!formatted || !anchorLabel) return
            onQueueAnnotation({
              filePath: effectiveSource,
              anchorLabel,
              excerpt,
              comment,
              formattedText: formatted,
            })
          } : undefined}
          onSubmit={(comment) => {
            const formatted = buildMessage(comment)
            if (formatted) onSendToChat?.(formatted)
          }}
        />
      )}
    </div>
  )
}
