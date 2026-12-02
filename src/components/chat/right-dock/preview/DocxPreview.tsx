import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { FileText, Info, Loader2 } from 'lucide-react'
import { EmptyState } from '../../../foundation/EmptyState'
import { SegmentedControl } from '../../../foundation/SegmentedControl'
import { WorkspaceSubtoolbar } from '../../../foundation/WorkspaceSubtoolbar'
import { AnnotationBar } from './AnnotationBar'
import { DocumentAnnotationPinsOverlay } from './DocumentAnnotationPinsOverlay'
import { PdfPreview, type PdfPreviewPage } from './PdfPreview'
import { formatDocxSelectionAnnotation, sanitizeDocxHtml, type AnnotationQueueItem } from './annotation-format'
import { toggleFileAnnotateMode, useFileAnnotateMode } from './annotation-store'

const EMPTY_PDF_PAGES: PdfPreviewPage[] = []

interface DocxPreviewProps {
  filePath: string
  htmlContent: string
  /** 原始 .docx 二进制的 base64 载荷，存在时优先使用 docx-preview 秒开高保真渲染 */
  docxBase64?: string
  /** 本机是否检测到 WPS / Office / LibreOffice 可用于导出原版 PDF 视图 */
  nativePdfAvailable?: boolean
  /** 转换过程中的温和提示（例如未支持的高级样式） */
  notices?: string[]
  onOpenExternal?: () => void
  onSendToChat?: (text: string) => void
  onQueueAnnotation?: (item: Omit<AnnotationQueueItem, 'id' | 'createdAt'>) => void
}

function decodeBase64ToArrayBuffer(base64: string): ArrayBuffer | null {
  if (!base64 || typeof atob !== 'function') return null
  try {
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes.buffer
  } catch {
    return null
  }
}

/**
 * 背景：用户希望在右侧工作区高保真阅读 Word（.docx）文档（含复杂简历布局表与分栏），并划选关键段落批注发回对话；
 * 但 Word 原生 A4 物理宽度（约 794px）在较窄的右坞内若不做缩放，会把左右两端同时挤出居中容器外导致显示不全。
 * 设计意图：有 docxBase64 时默认使用 docx-preview 渲染，并在渲染后按容器可用宽度自动计算等比缩放倍率（zoom），保证窄坞也能完整看全左右边界；
 * 检测到本机办公套件时提供「原版 PDF」切换；无二进制载荷或渲染异常时自动降级到清洗后的语义 HTML。
 * 关键约束：降级 HTML 必须经 sanitizeDocxHtml 清洗；仅捕获归属本容器内的划词；缩放仅作用于纸面宿主，不影响划词和外层工具条。
 */
export function DocxPreview({
  filePath,
  htmlContent,
  docxBase64,
  nativePdfAvailable = false,
  notices: _notices,
  onOpenExternal,
  onSendToChat,
  onQueueAnnotation,
}: DocxPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const contentHostRef = useRef<HTMLDivElement>(null)
  const docxHostRef = useRef<HTMLDivElement>(null)
  const docxStyleRef = useRef<HTMLDivElement>(null)
  const naturalPageWidthRef = useRef(0)
  const annotateMode = useFileAnnotateMode(filePath)
  const [selectedText, setSelectedText] = useState('')
  const [viewMode, setViewMode] = useState<'rich' | 'nativePdf'>('rich')
  const [docxRenderFailed, setDocxRenderFailed] = useState(false)
  const [docxRendering, setDocxRendering] = useState(false)
  const [fitScale, setFitScale] = useState(1)
  const [nativePdfBase64, setNativePdfBase64] = useState<string | null>(null)
  const [nativePdfLoading, setNativePdfLoading] = useState(false)
  const [nativePdfError, setNativePdfError] = useState<string | null>(null)

  const canConvertNativePdf = Boolean(
    nativePdfAvailable && typeof window !== 'undefined' && window.electronAPI?.project.convertOfficeToPdf,
  )

  const updateFitScale = useCallback(() => {
    const container = containerRef.current
    const naturalWidth = naturalPageWidthRef.current
    if (!container || naturalWidth <= 0) {
      setFitScale(1)
      return
    }
    const styles = window.getComputedStyle(container)
    const padX = (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0)
    const availableWidth = container.clientWidth - padX - 4
    if (availableWidth <= 0) return
    const next = Math.min(1, Math.max(0.35, availableWidth / naturalWidth))
    setFitScale(Number(next.toFixed(4)))
  }, [])

  useEffect(() => {
    naturalPageWidthRef.current = 0
    setFitScale(1)
    setSelectedText('')
    setViewMode('rich')
    setDocxRenderFailed(false)
    setNativePdfBase64(null)
    setNativePdfLoading(false)
    setNativePdfError(null)
  }, [filePath, htmlContent, docxBase64])

  const useDocxPreviewEngine = Boolean(docxBase64 && !docxRenderFailed)

  // 监听工作区容器宽度变化，实时维持 A4 纸面等比完整适配
  useEffect(() => {
    if (viewMode !== 'rich' || !useDocxPreviewEngine) return
    const container = containerRef.current
    if (!container) return
    updateFitScale()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => updateFitScale())
    observer.observe(container)
    return () => observer.disconnect()
  }, [viewMode, useDocxPreviewEngine, updateFitScale])

  // 使用 docx-preview 渲染高保真 Word 版面
  useEffect(() => {
    if (viewMode !== 'rich' || !useDocxPreviewEngine || !docxBase64) return
    const host = docxHostRef.current
    const styleHost = docxStyleRef.current
    if (!host || !styleHost) return

    let cancelled = false
    naturalPageWidthRef.current = 0
    setFitScale(1)
    setDocxRendering(true)
    host.innerHTML = ''
    styleHost.innerHTML = ''

    const buf = decodeBase64ToArrayBuffer(docxBase64)
    if (!buf) {
      setDocxRenderFailed(true)
      setDocxRendering(false)
      return
    }

    void import('docx-preview')
      .then(async (docx) => {
        if (cancelled) return
        await docx.renderAsync(buf, host, styleHost, {
          className: 'docx-preview-doc',
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: true,
          breakPages: true,
          useBase64URL: true,
        })
        if (cancelled) return
        const pages = host.querySelectorAll<HTMLElement>('.docx-preview-doc-wrapper > section.docx-preview-doc, .docx-wrapper > section.docx')
        let maxPageWidth = 0
        pages.forEach((page) => {
          maxPageWidth = Math.max(maxPageWidth, page.offsetWidth, page.scrollWidth)
        })
        naturalPageWidthRef.current = maxPageWidth || host.scrollWidth || 0
        requestAnimationFrame(() => {
          if (!cancelled) updateFitScale()
        })
      })
      .catch(() => {
        if (!cancelled) setDocxRenderFailed(true)
      })
      .finally(() => {
        if (!cancelled) setDocxRendering(false)
      })

    return () => {
      cancelled = true
    }
  }, [viewMode, useDocxPreviewEngine, docxBase64, updateFitScale])

  // 按需调用本机 WPS/Office/LibreOffice 静默转 PDF（有主进程缓存）
  useEffect(() => {
    if (viewMode !== 'nativePdf' || !canConvertNativePdf || nativePdfBase64 || nativePdfLoading) return
    let cancelled = false
    setNativePdfLoading(true)
    setNativePdfError(null)
    void window.electronAPI?.project.convertOfficeToPdf(filePath)
      .then((res) => {
        if (cancelled) return
        if (res?.ok && res.pdfBase64) {
          setNativePdfBase64(res.pdfBase64)
        } else {
          setNativePdfError(res?.ok === false ? res.error : '原版转换失败，已切回预览')
          setViewMode('rich')
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNativePdfError('原版转换失败，已切回预览')
          setViewMode('rich')
        }
      })
      .finally(() => {
        if (!cancelled) setNativePdfLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [viewMode, canConvertNativePdf, filePath, nativePdfBase64, nativePdfLoading])

  const safeHtml = useMemo(() => sanitizeDocxHtml(htmlContent), [htmlContent])

  const captureSelection = () => {
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed || !containerRef.current) return
    const anchor = selection.anchorNode
    const focus = selection.focusNode
    if (!anchor || !focus) return
    if (!containerRef.current.contains(anchor) || !containerRef.current.contains(focus)) return
    const text = selection.toString().replace(/\s+/g, ' ').trim()
    if (text) setSelectedText(text.slice(0, 600))
  }

  if (!useDocxPreviewEngine && !safeHtml.trim()) {
    return (
      <div className="workspace-surface-stage flex h-full flex-col" data-testid="docx-preview-empty">
        <EmptyState
          variant="minimal"
          icon={<FileText size={18} />}
          title="暂无可展示内容"
          description="该 Word 文档没有可展示的正文内容。"
        />
      </div>
    )
  }

  const viewToggle = canConvertNativePdf ? (
    <SegmentedControl
      ariaLabel="Word 视图切换"
      value={viewMode}
      onChange={(id) => setViewMode(id as 'rich' | 'nativePdf')}
      items={[
        { id: 'rich', label: '预览' },
        { id: 'nativePdf', label: '原版' },
      ]}
    />
  ) : null

  if (viewMode === 'nativePdf') {
    if (nativePdfLoading && !nativePdfBase64) {
      return (
        <div className="flex h-full min-h-0 flex-col" data-testid="docx-preview">
          <WorkspaceSubtoolbar
            leading={viewToggle}
            onOpenExternal={onOpenExternal}
          />
          <div className="workspace-surface-stage flex min-h-0 flex-1 items-center justify-center gap-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>
            <Loader2 size={14} className="animate-spin" />
            <span>正在生成原版视图…</span>
          </div>
        </div>
      )
    }

    if (nativePdfBase64) {
      return (
        <div className="flex h-full min-h-0 flex-col" data-testid="docx-preview">
          <PdfPreview
            filePath={filePath}
            pages={EMPTY_PDF_PAGES}
            pdfBase64={nativePdfBase64}
            leadingControl={viewToggle}
            onOpenExternal={onOpenExternal}
            onSendToChat={onSendToChat}
            onQueueAnnotation={onQueueAnnotation}
          />
        </div>
      )
    }
  }

  const noticeText = nativePdfError

  return (
    <div className="relative flex h-full min-h-0 flex-col" data-testid="docx-preview">
      {(viewToggle || noticeText || onOpenExternal) && (
        <WorkspaceSubtoolbar
          leading={
            <>
              {viewToggle ?? (
                <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>Word 文档</span>
              )}
              {noticeText && (
                <span
                  className="inline-flex items-center"
                  style={{ color: 'var(--warning)' }}
                  title={noticeText}
                  aria-label={noticeText}
                >
                  <Info size={12} aria-hidden="true" />
                </span>
              )}
            </>
          }
          annotateAction={(onSendToChat || onQueueAnnotation)
            ? { active: annotateMode, onToggle: () => toggleFileAnnotateMode(filePath) }
            : undefined}
          onOpenExternal={onOpenExternal}
        />
      )}

      <div
        ref={containerRef}
        className="workspace-surface-stage min-h-0 flex-1 overflow-auto px-3 pb-28 pt-1.5 select-text sm:px-5"
        onMouseUp={captureSelection}
        onKeyUp={captureSelection}
      >
        {useDocxPreviewEngine ? (
          <div ref={contentHostRef} className="relative mx-auto w-full">
            <div ref={docxStyleRef} />
            {docxRendering && (
              <div className="flex items-center justify-center gap-2 py-12 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                <Loader2 size={14} className="animate-spin" />
                <span>正在加载 Word 版面…</span>
              </div>
            )}
            <div
              ref={docxHostRef}
              className="docx-preview-host"
              style={{ zoom: fitScale } as CSSProperties}
              data-testid="docx-rich-host"
            />
            <DocumentAnnotationPinsOverlay
              contentRef={contentHostRef}
              filePath={filePath}
              layoutKey={`${fitScale}-${docxRendering}`}
            />
          </div>
        ) : (
          <div ref={contentHostRef} className="relative mx-auto max-w-[680px]">
            <article
              className="workspace-surface-paper docx-prose rounded-[var(--radius-card)] border px-7 py-6 text-[13.5px] leading-7"
              style={{ color: 'var(--text-primary)' }}
              dangerouslySetInnerHTML={{ __html: safeHtml }}
            />
            <DocumentAnnotationPinsOverlay
              contentRef={contentHostRef}
              filePath={filePath}
              layoutKey={safeHtml.length}
            />
          </div>
        )}
      </div>

      {(onSendToChat || onQueueAnnotation) && (
        <AnnotationBar
          testId="docx-annotation-bar"
          filePath={filePath}
          anchorLabel={selectedText ? `已划选 ${selectedText.length} 字` : null}
          selectionActive={Boolean(selectedText)}
          excerpt={selectedText || undefined}
          emptyHint="划选正文片段即可引用批注"
          placeholder="例如：帮我把这段表述改得更简洁专业…"
          onClearAnchor={selectedText ? () => setSelectedText('') : undefined}
          onAddToQueue={onQueueAnnotation ? (comment) => {
            onQueueAnnotation({
              filePath,
              anchorLabel: selectedText ? `已划选 ${selectedText.length} 字` : '整篇文档',
              excerpt: selectedText || undefined,
              comment,
              formattedText: formatDocxSelectionAnnotation({
                filePath,
                selectedText,
                comment,
              }),
            })
          } : undefined}
          onSubmit={(comment) => {
            onSendToChat?.(formatDocxSelectionAnnotation({
              filePath,
              selectedText,
              comment,
            }))
          }}
        />
      )}
    </div>
  )
}
