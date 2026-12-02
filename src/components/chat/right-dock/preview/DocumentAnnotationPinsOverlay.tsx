import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ActionButton } from '../../../foundation/ActionButton'
import {
  setActiveWorkspaceAnnotationId,
  setFileAnnotateMode,
  useFileAnnotateMode,
  useWorkspaceAnnotationState,
} from './annotation-store'

interface PinRect {
  top: number
  left: number
  width: number
  height: number
}

interface PositionedPin {
  id: string
  num: number
  comment: string
  rects: PinRect[]
  badgeTop: number
  badgeLeft: number
}

interface DocumentAnnotationPinsOverlayProps {
  /** 包含文档真实正文 DOM 的节点引用 */
  contentRef: RefObject<HTMLElement | null>
  /** 当前打开的文件路径，仅匹配归属该文件的队列批注 */
  filePath: string
  /** 文档内容、缩放比例或渲染态变化时触发坐标重算 */
  layoutKey?: unknown
}

const ENCLOSING_BLOCK_TAGS = new Set(['P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'TD', 'TH', 'DIV'])

/**
 * 背景：锚定到外层 pre/table 卡片最右端在宽屏下会让编号圆标飘离高亮内容过远；只取选区右端则在行中划选几个字时会压住同一行后面的正文。
 * 设计意图：默认紧贴高亮区域最右端（highlightRight），并向最近块级容器核对首行同一水平线是否存在更靠后的正文；若无则紧贴高亮右端，若有则自动顺延至该行文字实际结尾右侧。
 * 关键约束：遍历严格止步于 contentEl 内部，不得越出宿主卡片边界。
 */
function resolveHighlightPinRightEdge(
  range: Range,
  contentEl: HTMLElement,
  overlayRect: DOMRect,
  rects: PinRect[],
): number {
  const first = rects[0]
  const highlightRight = Math.max(...rects.map((r) => r.left + r.width))
  const firstMidY = first.top + first.height / 2
  const bandTolerance = Math.max(10, first.height * 0.65)

  let cursor: HTMLElement | null =
    range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.parentElement
      : (range.startContainer as HTMLElement | null)

  let nearestBlock: HTMLElement | null = null
  while (cursor && cursor !== contentEl) {
    if (ENCLOSING_BLOCK_TAGS.has(cursor.tagName) || cursor.classList.contains('cm-line')) {
      nearestBlock = cursor
      break
    }
    cursor = cursor.parentElement
  }

  if (!nearestBlock) return highlightRight

  let sameLineMaxRight = highlightRight
  try {
    const blockRange = document.createRange()
    blockRange.selectNodeContents(nearestBlock)
    for (const blockRect of Array.from(blockRange.getClientRects())) {
      if (blockRect.width <= 0.5 || blockRect.height <= 0.5) continue
      const rectTop = blockRect.top - overlayRect.top
      const rectMidY = rectTop + blockRect.height / 2
      if (Math.abs(rectMidY - firstMidY) <= bandTolerance) {
        sameLineMaxRight = Math.max(sameLineMaxRight, blockRect.right - overlayRect.left)
      }
    }
  } catch {
    return highlightRight
  }

  return sameLineMaxRight
}

function buildStrippedTextIndex(root: HTMLElement): {
  stripped: string
  positions: Array<{ node: Text; offset: number }>
} {
  const positions: Array<{ node: Text; offset: number }> = []
  const chars: string[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement
      if (!parent || parent.closest('[data-annotation-pins-overlay="true"]')) {
        return NodeFilter.FILTER_REJECT
      }
      return NodeFilter.FILTER_ACCEPT
    },
  })

  let current = walker.nextNode()
  while (current) {
    const textNode = current as Text
    const value = textNode.nodeValue ?? ''
    for (let i = 0; i < value.length; i++) {
      const ch = value[i]
      if (!/\s/.test(ch)) {
        chars.push(ch)
        positions.push({ node: textNode, offset: i })
      }
    }
    current = walker.nextNode()
  }

  return { stripped: chars.join(''), positions }
}

function findMatchedRange(
  index: { stripped: string; positions: Array<{ node: Text; offset: number }> },
  excerpt: string,
): Range | null {
  const clean = excerpt.replace(/\s+/g, '')
  if (!clean || !index.stripped) return null

  // 优先取较长前缀确保唯一命中；文本被裁切或跨块时依次缩窄匹配长度兜底
  const lengths = [64, 36, 18]
  let startIdx = -1
  let matchLen = 0
  for (const len of lengths) {
    const candidate = clean.slice(0, Math.min(clean.length, len))
    if (candidate.length < 2) continue
    const found = index.stripped.indexOf(candidate)
    if (found >= 0) {
      startIdx = found
      // 尽量延伸到 clean 完整长度以覆盖多行高亮
      const fullSlice = clean.slice(0, Math.min(clean.length, 160))
      matchLen = index.stripped.startsWith(fullSlice, found) ? fullSlice.length : candidate.length
      break
    }
  }

  if (startIdx < 0 || matchLen <= 0) return null
  const startPos = index.positions[startIdx]
  const endPos = index.positions[Math.min(index.positions.length - 1, startIdx + matchLen - 1)]
  if (!startPos || !endPos) return null

  try {
    const range = document.createRange()
    range.setStart(startPos.node, startPos.offset)
    range.setEnd(endPos.node, endPos.offset + 1)
    return range
  } catch {
    return null
  }
}

/**
 * 背景：底部批注队列的 `1 / 2 / 3` 此前仅在 HTML iframe 内画了序号图钉，Markdown / Word / 代码预览虽有划词批注却不在正文上呈现标记，底栏显隐眼睛按钮也不生效。
 * 设计意图：无侵入地通过 Range + getClientRects 在只读叠加层绘制主题高亮块与可点击 `1 / 2 / 3` 圆标，绝不改写 TipTap、docx-preview 或 CodeMirror 内部 DOM。
 * 关键约束：使用 Foundation `ActionButton` 渲染序号圆标；容器必须位于 `relative` 定位宿主内，且响应 `pinsVisible` 与宿主尺寸变化自动重算位置。
 */
export function DocumentAnnotationPinsOverlay({
  contentRef,
  filePath,
  layoutKey,
}: DocumentAnnotationPinsOverlayProps) {
  const { items, pinsVisible, activeAnnotationId } = useWorkspaceAnnotationState()
  const annotateMode = useFileAnnotateMode(filePath)
  const showPins = annotateMode && pinsVisible
  const overlayRef = useRef<HTMLDivElement>(null)
  const [pins, setPins] = useState<PositionedPin[]>([])

  const fileItems = useMemo(
    () =>
      items
        .map((item, idx) => ({ item, num: idx + 1 }))
        .filter(({ item }) => item.filePath === filePath && Boolean(item.excerpt?.trim())),
    [items, filePath],
  )

  const recompute = useCallback(() => {
    const contentEl = contentRef.current
    const overlayEl = overlayRef.current
    if (!showPins || fileItems.length === 0 || !contentEl || !overlayEl) {
      setPins([])
      return
    }

    const overlayRect = overlayEl.getBoundingClientRect()
    if (overlayRect.width <= 0 || overlayRect.height <= 0) return

    const index = buildStrippedTextIndex(contentEl)
    const nextPins: PositionedPin[] = []

    for (const { item, num } of fileItems) {
      const range = findMatchedRange(index, item.excerpt!)
      if (!range) continue
      const rects = Array.from(range.getClientRects())
        .filter((rect) => rect.width > 0.5 && rect.height > 0.5)
        .map((rect) => ({
          top: rect.top - overlayRect.top,
          left: rect.left - overlayRect.left,
          width: rect.width,
          height: rect.height,
        }))
      if (rects.length === 0) continue
      const first = rects[0]
      const anchorRight = resolveHighlightPinRightEdge(range, contentEl, overlayRect, rects)
      const maxBadgeLeft = Math.max(4, overlayRect.width - 24)
      let badgeLeft = Math.min(maxBadgeLeft, Math.max(4, Math.round(anchorRight + 8)))
      let badgeTop = Math.max(4, Math.round(first.top + Math.max(0, (first.height - 20) / 2)))
      while (
        nextPins.some(
          (existing) => Math.abs(existing.badgeLeft - badgeLeft) < 20 && Math.abs(existing.badgeTop - badgeTop) < 20,
        )
      ) {
        if (badgeLeft + 22 <= maxBadgeLeft) {
          badgeLeft += 22
        } else {
          badgeTop += 21
        }
      }
      nextPins.push({
        id: item.id,
        num,
        comment: item.comment,
        rects,
        badgeTop,
        badgeLeft,
      })
    }

    setPins(nextPins)
  }, [contentRef, fileItems, showPins])

  useLayoutEffect(() => {
    recompute()
  }, [recompute, layoutKey])

  useEffect(() => {
    if (!showPins || fileItems.length === 0) return
    const contentEl = contentRef.current
    if (!contentEl || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => recompute())
    observer.observe(contentEl)
    return () => observer.disconnect()
  }, [contentRef, fileItems.length, showPins, recompute])

  if (!showPins || fileItems.length === 0) return null

  return (
    <div
      ref={overlayRef}
      data-annotation-pins-overlay="true"
      aria-hidden={pins.length === 0}
      className="pointer-events-none absolute inset-0 z-10 overflow-visible"
    >
      {pins.map((pin) => {
        const active = pin.id === activeAnnotationId
        return (
          <div key={pin.id}>
            {pin.rects.map((rect, idx) => (
              <div
                key={idx}
                className="pointer-events-none absolute rounded-[3px] transition-colors"
                style={{
                  top: rect.top,
                  left: rect.left,
                  width: rect.width,
                  height: rect.height,
                  background: active
                    ? 'color-mix(in srgb, var(--accent) 22%, transparent)'
                    : 'color-mix(in srgb, var(--accent) 11%, transparent)',
                }}
              />
            ))}
            <ActionButton
              type="button"
              variant="plain"
              size="sm"
              data-testid={`document-annotation-pin-${pin.num}`}
              title={`#${pin.num}：${pin.comment}`}
              aria-label={`查看批注 #${pin.num}：${pin.comment}`}
              className="pointer-events-auto !absolute !h-5 !min-h-5 !w-5 !min-w-5 !rounded-full !border-0 !p-0 !text-[11px] font-bold transition-transform hover:scale-110"
              style={{
                top: pin.badgeTop,
                left: pin.badgeLeft,
                background: 'var(--accent-emphasis)',
                color: 'var(--bg-primary)',
                boxShadow: active
                  ? '0 0 0 2px var(--card-bg), 0 0 0 4px color-mix(in srgb, var(--accent) 42%, transparent)'
                  : '0 0 0 2px var(--card-bg), 0 2px 6px color-mix(in srgb, var(--accent-emphasis) 35%, transparent)',
                transform: active ? 'scale(1.12)' : undefined,
              }}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                const rect = e.currentTarget.getBoundingClientRect()
                setFileAnnotateMode(filePath, true)
                setActiveWorkspaceAnnotationId(pin.id, {
                  top: rect.top,
                  left: rect.left,
                  bottom: rect.bottom,
                  right: rect.right,
                  width: rect.width,
                  height: rect.height,
                })
              }}
            >
              {pin.num}
            </ActionButton>
          </div>
        )
      })}
    </div>
  )
}
