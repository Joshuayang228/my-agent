import { useRef, useState, type MouseEvent } from 'react'
import { ImagePreviewImage } from '../../../foundation/ImagePreviewImage'
import { WorkspaceSubtoolbar } from '../../../foundation/WorkspaceSubtoolbar'
import { AnnotationBar, type AnnotationAnchorRect } from './AnnotationBar'
import { formatImageRegionAnnotation, type AnnotationQueueItem } from './annotation-format'
import { toggleFileAnnotateMode, useFileAnnotateMode } from './annotation-store'

interface ImageAnnotatePreviewProps {
  filePath: string
  fileName: string
  dataUrl: string
  onOpenExternal?: () => void
  onSendToChat?: (text: string) => void
  onQueueAnnotation?: (item: Omit<AnnotationQueueItem, 'id' | 'createdAt'>) => void
}

interface ImageSelectionBox {
  /** 相对于图片的百分比坐标（0~100） */
  x1: number
  y1: number
  x2: number
  y2: number
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)))
}

/**
 * 背景：图片预览此前仅支持点击放大，无法像文档/HTML/表格一样在批注模式下标注局部区域发给 AI。
 * 设计意图：复用统一 WorkspaceSubtoolbar 批注开关与两段式 AnnotationBar；
 * 平时保持点击放大预览零打扰；开启批注模式后，可在图片上点击或拖拽框选局部区域，
 * 松手后在框选区域正上方就地弹出「提出修改要求 Ctrl Shift X」轻胶囊并记录百分比坐标。
 * 关键约束：仅在 annotateMode=true 时拦截图片指针事件；不修改原图文件。
 */
export function ImageAnnotatePreview({
  filePath,
  fileName,
  dataUrl,
  onOpenExternal,
  onSendToChat,
  onQueueAnnotation,
}: ImageAnnotatePreviewProps) {
  const annotateMode = useFileAnnotateMode(filePath)
  const imgBoxRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const [box, setBox] = useState<ImageSelectionBox | null>(null)
  const [anchorRect, setAnchorRect] = useState<AnnotationAnchorRect | null>(null)

  const getRelativePct = (event: MouseEvent<HTMLDivElement>): { x: number; y: number } | null => {
    const el = imgBoxRef.current
    if (!el) return null
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      x: clampPct(((event.clientX - rect.left) / rect.width) * 100),
      y: clampPct(((event.clientY - rect.top) / rect.height) * 100),
    }
  }

  const updateViewportRect = (sel: ImageSelectionBox) => {
    const el = imgBoxRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const minX = Math.min(sel.x1, sel.x2)
    const maxX = Math.max(sel.x1, sel.x2)
    const minY = Math.min(sel.y1, sel.y2)
    const maxY = Math.max(sel.y1, sel.y2)
    const left = rect.left + (minX / 100) * rect.width
    const right = rect.left + (maxX / 100) * rect.width
    const top = rect.top + (minY / 100) * rect.height
    const bottom = rect.top + (maxY / 100) * rect.height
    setAnchorRect({
      top,
      left,
      bottom: Math.max(bottom, top + 12),
      right: Math.max(right, left + 12),
      width: Math.max(12, right - left),
      height: Math.max(12, bottom - top),
    })
  }

  const normalized = box ? {
    minX: Math.min(box.x1, box.x2),
    maxX: Math.max(box.x1, box.x2),
    minY: Math.min(box.y1, box.y2),
    maxY: Math.max(box.y1, box.y2),
  } : null

  const isPoint = normalized ? (normalized.maxX - normalized.minX < 2 && normalized.maxY - normalized.minY < 2) : false
  const regionLabel = normalized
    ? isPoint
      ? `点位 (${normalized.minX}%, ${normalized.minY}%)`
      : `区域 (${normalized.minX}%, ${normalized.minY}%) ~ (${normalized.maxX}%, ${normalized.maxY}%)`
    : '整张图片'

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="image-annotate-preview">
      <WorkspaceSubtoolbar
        leading={
          <span className="truncate font-medium" style={{ color: 'var(--text-secondary)' }}>
            {fileName}
          </span>
        }
        annotateAction={(onSendToChat || onQueueAnnotation)
          ? { active: annotateMode, onToggle: () => toggleFileAnnotateMode(filePath) }
          : undefined}
        onOpenExternal={onOpenExternal}
      />

      <div className="workspace-surface-stage flex min-h-0 flex-1 flex-col items-center justify-center gap-2.5 overflow-auto p-4">
        <div
          ref={imgBoxRef}
          className={`workspace-surface-paper workspace-image-checker relative flex max-w-full items-center justify-center overflow-hidden rounded-[var(--radius-card)] border p-1.5 ${annotateMode ? 'cursor-crosshair select-none' : ''}`}
          onMouseDown={(event) => {
            if (!annotateMode || event.button !== 0) return
            event.preventDefault()
            const pt = getRelativePct(event)
            if (!pt) return
            const next = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y }
            setBox(next)
            setAnchorRect(null)
            setDragging(true)
          }}
          onMouseMove={(event) => {
            if (!dragging || !annotateMode) return
            const pt = getRelativePct(event)
            if (!pt) return
            setBox((prev) => prev ? { ...prev, x2: pt.x, y2: pt.y } : null)
          }}
          onMouseUp={() => {
            if (!dragging) return
            setDragging(false)
            if (box) updateViewportRect(box)
          }}
          onMouseLeave={() => {
            if (!dragging) return
            setDragging(false)
            if (box) updateViewportRect(box)
          }}
        >
          {annotateMode ? (
            <img
              src={dataUrl}
              alt={fileName}
              draggable={false}
              className="pointer-events-none max-h-[calc(100vh-160px)] max-w-full rounded-[var(--radius-md)] object-contain"
            />
          ) : (
            <ImagePreviewImage
              src={dataUrl}
              alt={fileName}
              className="max-h-[calc(100vh-160px)] max-w-full rounded-[var(--radius-md)] object-contain"
              buttonClassName="flex max-h-full max-w-full items-center justify-center"
            />
          )}

          {annotateMode && normalized && (
            isPoint ? (
              <span
                className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md"
                style={{
                  left: `${normalized.minX}%`,
                  top: `${normalized.minY}%`,
                  background: '#2563eb',
                }}
              />
            ) : (
              <div
                className="pointer-events-none absolute rounded-sm border-2"
                style={{
                  left: `${normalized.minX}%`,
                  top: `${normalized.minY}%`,
                  width: `${Math.max(1, normalized.maxX - normalized.minX)}%`,
                  height: `${Math.max(1, normalized.maxY - normalized.minY)}%`,
                  borderColor: '#2563eb',
                  background: 'rgba(37, 99, 235, 0.14)',
                }}
              />
            )
          )}
        </div>

        <span className="select-none text-[11px]" style={{ color: 'var(--text-muted)' }}>
          {annotateMode ? '在图片上点击或拖拽框选区域即可批注' : '点击图片放大查看'}
        </span>
      </div>

      {(onSendToChat || onQueueAnnotation) && (
        <AnnotationBar
          testId="image-annotation-bar"
          filePath={filePath}
          anchorLabel={normalized ? regionLabel : null}
          anchorRect={anchorRect}
          selectionActive={Boolean(normalized && !dragging)}
          excerpt={normalized ? `已标记图片${regionLabel}` : undefined}
          emptyHint="在图片上点击或框选区域即可批注"
          placeholder="例如：帮我调整这个区域的配色或文字排版…"
          onClearAnchor={normalized ? () => { setBox(null); setAnchorRect(null) } : undefined}
          onAddToQueue={onQueueAnnotation ? (comment) => {
            onQueueAnnotation({
              filePath,
              anchorLabel: regionLabel,
              excerpt: fileName,
              comment,
              formattedText: formatImageRegionAnnotation({
                filePath,
                regionLabel,
                comment,
              }),
            })
          } : undefined}
          onSubmit={(comment) => {
            onSendToChat?.(formatImageRegionAnnotation({
              filePath,
              regionLabel,
              comment,
            }))
          }}
        />
      )}
    </div>
  )
}
