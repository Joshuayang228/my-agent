import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Table2, X } from 'lucide-react'
import { ActionButton } from '../../../foundation/ActionButton'
import { Badge } from '../../../foundation/Badge'
import { EmptyState } from '../../../foundation/EmptyState'
import { IconButton } from '../../../foundation/IconButton'
import { SegmentedControl } from '../../../foundation/SegmentedControl'
import { TextField } from '../../../foundation/TextField'
import { WorkspaceSubtoolbar } from '../../../foundation/WorkspaceSubtoolbar'
import { AnnotationBar, type AnnotationAnchorRect } from './AnnotationBar'
import {
  setActiveWorkspaceAnnotationId,
  setFileAnnotateMode,
  toggleFileAnnotateMode,
  useFileAnnotateMode,
  useWorkspaceAnnotationState,
} from './annotation-store'
import {
  columnIndexToLetter,
  formatCellRange,
  formatSpreadsheetAnnotation,
  isCellInRange,
  normalizeCellRange,
  parseSpreadsheetAnchorCell,
  type AnnotationQueueItem,
  type CellRange,
  type SpreadsheetSheetData,
} from './annotation-format'
import type { SpreadsheetCellEditInput } from '../../../../shared/types'

interface SpreadsheetPreviewProps {
  filePath: string
  sheets: SpreadsheetSheetData[]
  mtimeMs?: number
  onOpenExternal?: () => void
  onDirtyChange?: (dirty: boolean) => void
  onRegisterSaveHandler?: (handler: (() => Promise<{ ok: boolean; error?: string }>) | null) => void
  onSendToChat?: (text: string) => void
  onQueueAnnotation?: (item: Omit<AnnotationQueueItem, 'id' | 'createdAt'>) => void
}

function isNumericCell(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  return /^[+-]?\d[\d,]*(?:\.\d+)?%?$/.test(trimmed)
}

/**
 * 背景：用户需要在右侧工作区直接查看 Excel/CSV 内容并框选具体单元格区域向 AI 提问或下达修改指令。
 * 设计意图：展示 A/B/C 列标与 1/2/3 行号、表头与轻斑马纹、数字右对齐、外围统一矩形选区描边以及双态渐进批注条。
 * 关键约束：拖拽态在 window mouseup 自动收口，避免拖出表外后锁死选区；大表截断状态与空表分别用清晰状态呈现。
 */
export function SpreadsheetPreview({ filePath, sheets, mtimeMs, onOpenExternal, onDirtyChange, onRegisterSaveHandler, onSendToChat, onQueueAnnotation }: SpreadsheetPreviewProps) {
  const { items: annotationItems, pinsVisible, activeAnnotationId } = useWorkspaceAnnotationState()
  const annotateMode = useFileAnnotateMode(filePath)
  const [sheetIndex, setSheetIndex] = useState(0)
  const [range, setRange] = useState<CellRange | null>(null)
  const [dragging, setDragging] = useState(false)
  const [localSheets, setLocalSheets] = useState(sheets)
  const [editing, setEditing] = useState<{ row: number; col: number; value: string } | null>(null)
  const [selectionRect, setSelectionRect] = useState<AnnotationAnchorRect | null>(null)
  const tableRef = useRef<HTMLTableElement>(null)
  const [edits, setEdits] = useState<SpreadsheetCellEditInput[]>([])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const editsRef = useRef(edits)
  const savingRef = useRef(saving)
  const activeSheetRef = useRef<SpreadsheetSheetData | null>(null)
  editsRef.current = edits
  savingRef.current = saving

  const activeSheet = localSheets[sheetIndex] ?? localSheets[0] ?? null
  activeSheetRef.current = activeSheet

  useEffect(() => {
    setLocalSheets(sheets)
    setSheetIndex(0)
    setRange(null)
    setDragging(false)
    setEditing(null)
    setEdits([])
    setSaveError(null)
    onDirtyChange?.(false)
  }, [filePath, sheets])

  const mtimeRef = useRef(mtimeMs)
  useEffect(() => {
    mtimeRef.current = mtimeMs
  }, [filePath, mtimeMs])

  const saveEdits = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!editsRef.current.length) return { ok: true }
    if (savingRef.current || !activeSheetRef.current) return { ok: false, error: '正在保存中，请稍候' }
    setSaving(true)
    setSaveError(null)
    try {
      const result = await window.electronAPI?.project.saveSpreadsheetCells({
        filePath,
        expectedMtimeMs: mtimeRef.current,
        edits: editsRef.current,
      })
      if (!result || !result.ok) {
        const msg = result?.error || '保存失败，请重试'
        setSaveError(msg)
        return { ok: false, error: msg }
      }
      if (typeof result.mtimeMs === 'number') mtimeRef.current = result.mtimeMs
      setLocalSheets(result.sheets)
      setEdits([])
      setEditing(null)
      onDirtyChange?.(false)
      return { ok: true }
    } catch {
      const msg = '文件保存失败，可能正被其他应用占用；请关闭 WPS/Excel 后重试'
      setSaveError(msg)
      return { ok: false, error: msg }
    } finally {
      setSaving(false)
    }
  }, [filePath, onDirtyChange])

  useEffect(() => {
    onRegisterSaveHandler?.(saveEdits)
    return () => onRegisterSaveHandler?.(null)
  }, [onRegisterSaveHandler, saveEdits])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && editsRef.current.length > 0) {
        event.preventDefault()
        void saveEdits()
        return
      }
      // 选中单个可编辑非公式格时按 Enter 进入编辑（不抢输入框焦点）
      if (
        event.key === 'Enter'
        && !editing
        && range
        && activeSheet?.editable
        && range.start.row === range.end.row
        && range.start.col === range.end.col
        && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
      ) {
        const { row, col } = range.start
        const style = activeSheet.cellStyles?.[`${row}:${col}`]
        if (!style?.isFormula) {
          event.preventDefault()
          setEditing({ row, col, value: activeSheet.rows[row]?.[col] ?? '' })
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeSheet, editing, range, saveEdits])

  const commitCell = (row: number, col: number, value: string) => {
    if (!activeSheet || !activeSheet.editable) return
    const style = activeSheet.cellStyles?.[`${row}:${col}`]
    if (style?.isFormula) return
    setLocalSheets((current) => current.map((sheet, idx) => {
      if (idx !== sheetIndex) return sheet
      const nextRows = sheet.rows.map((line) => [...line])
      while (nextRows.length <= row) nextRows.push([])
      while (nextRows[row].length <= col) nextRows[row].push('')
      nextRows[row][col] = value
      return { ...sheet, rows: nextRows }
    }))
    setEdits((current) => {
      const next = current.filter((item) => !(item.sheetIndex === sheetIndex && item.row === row && item.col === col))
      return [...next, { sheetIndex, sheetName: activeSheet.name, row, col, value }]
    })
    onDirtyChange?.(true)
    setEditing(null)
  }

  useEffect(() => {
    if (!dragging) return
    const stop = () => setDragging(false)
    window.addEventListener('mouseup', stop)
    return () => window.removeEventListener('mouseup', stop)
  }, [dragging])

  const colCount = useMemo(() => {
    if (!activeSheet) return 0
    return activeSheet.rows.reduce((max, row) => Math.max(max, row.length), 0)
  }, [activeSheet])

  const mergeMaps = useMemo(() => {
    const spans = new Map<string, { rowSpan: number; colSpan: number }>()
    const hidden = new Set<string>()
    for (const m of activeSheet?.merges ?? []) {
      const rowSpan = Math.max(1, m.endRow - m.startRow + 1)
      const colSpan = Math.max(1, m.endCol - m.startCol + 1)
      if (rowSpan === 1 && colSpan === 1) continue
      spans.set(`${m.startRow}:${m.startCol}`, { rowSpan, colSpan })
      for (let r = m.startRow; r <= m.endRow; r++) {
        for (let c = m.startCol; c <= m.endCol; c++) {
          if (r === m.startRow && c === m.startCol) continue
          hidden.add(`${r}:${c}`)
        }
      }
    }
    return { spans, hidden }
  }, [activeSheet?.merges])

  const bounds = useMemo(() => (range ? normalizeCellRange(range) : null), [range])
  const anchorLabel = activeSheet && range ? formatCellRange(activeSheet.name, range) : null
  const excerpt = useMemo(() => {
    if (!activeSheet || !bounds) return undefined
    const rCount = bounds.maxRow - bounds.minRow + 1
    const cCount = bounds.maxCol - bounds.minCol + 1
    const firstVal = activeSheet.rows[bounds.minRow]?.[bounds.minCol] ?? ''
    if (rCount === 1 && cCount === 1) {
      return firstVal ? `值：${firstVal}` : '空单元格'
    }
    return `已选 ${rCount} 行 × ${cCount} 列`
  }, [activeSheet, bounds])

  useEffect(() => {
    if (!range || dragging || !tableRef.current) {
      setSelectionRect(null)
      return
    }
    const cells = tableRef.current.querySelectorAll<HTMLElement>('td[data-selected="true"]')
    if (cells.length === 0) {
      setSelectionRect(null)
      return
    }
    let top = Infinity
    let left = Infinity
    let bottom = -Infinity
    let right = -Infinity
    cells.forEach((cell) => {
      const rect = cell.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) return
      top = Math.min(top, rect.top)
      left = Math.min(left, rect.left)
      bottom = Math.max(bottom, rect.bottom)
      right = Math.max(right, rect.right)
    })
    if (!Number.isFinite(top) || !Number.isFinite(left)) {
      setSelectionRect(null)
      return
    }
    setSelectionRect({
      top,
      left,
      bottom,
      right,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    })
  }, [range, dragging, sheetIndex])

  const isEmptySheet = !activeSheet || activeSheet.rows.length === 0 || colCount === 0

  const cellPins = useMemo(() => {
    const map = new Map<string, Array<{ id: string; num: number; comment: string }>>()
    if (!annotateMode || !pinsVisible || !activeSheet) return map
    annotationItems.forEach((item, idx) => {
      if (item.filePath !== filePath || !item.anchorLabel) return
      const parsed = parseSpreadsheetAnchorCell(item.anchorLabel)
      if (!parsed || parsed.sheetName !== activeSheet.name) return
      const key = `${parsed.row}:${parsed.col}`
      const list = map.get(key) ?? []
      list.push({ id: item.id, num: idx + 1, comment: item.comment })
      map.set(key, list)
    })
    return map
  }, [annotationItems, annotateMode, activeSheet, filePath, pinsVisible])

  return (
    <div className="relative flex h-full min-h-0 flex-col" data-testid="spreadsheet-preview">
      <WorkspaceSubtoolbar
        leading={
          <>
            {localSheets.length > 1 ? (
              <SegmentedControl
                ariaLabel="工作表切换"
                value={String(sheetIndex)}
                onChange={(id) => {
                  setSheetIndex(Number(id))
                  setRange(null)
                  setDragging(false)
                }}
                items={localSheets.map((sheet, idx) => ({ id: String(idx), label: sheet.name }))}
              />
            ) : activeSheet ? (
              <Badge>{activeSheet.name}</Badge>
            ) : null}
            <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {activeSheet ? `${activeSheet.rows.length} 行 × ${colCount} 列` : '0 行 × 0 列'}
            </span>
          </>
        }
        trailing={
          (activeSheet?.truncatedRows || activeSheet?.truncatedCols) ? (
            <span className="truncate text-[10px]" style={{ color: 'var(--warning, var(--text-muted))' }}>
              已截断预览（原表 {activeSheet.totalRows ?? '?'} × {activeSheet.totalCols ?? '?'}）
            </span>
          ) : undefined
        }
        annotateAction={!isEmptySheet && (onSendToChat || onQueueAnnotation)
          ? { active: annotateMode, onToggle: () => toggleFileAnnotateMode(filePath) }
          : undefined}
        saveAction={activeSheet?.editable ? {
          dirty: edits.length > 0,
          saving,
          count: edits.length,
          onSave: () => { void saveEdits() },
        } : undefined}
        onOpenExternal={onOpenExternal}
      />

      {isEmptySheet ? (
        <div className="workspace-surface-stage flex min-h-0 flex-1 flex-col" data-testid="spreadsheet-preview-empty">
          <EmptyState
            variant="minimal"
            icon={<Table2 size={18} />}
            title="工作表为空"
            description="当前工作表没有可展示的单元格。"
          />
        </div>
      ) : (
      <div className="workspace-surface-stage min-h-0 flex-1 overflow-auto px-3 pb-28 pt-1.5">
        <div className="workspace-surface-paper overflow-auto rounded-[var(--radius-md)] border select-none">
          <table ref={tableRef} className="w-max min-w-full border-collapse text-[11.5px]">
            <thead>
              <tr>
                <th
                  className="sticky top-0 left-0 z-20 w-9 border-r border-b px-1.5 py-1.5 text-center text-[10px] tabular-nums"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    background: 'color-mix(in srgb, var(--bg-secondary) 72%, var(--card-bg))',
                    color: 'var(--text-muted)',
                  }}
                >
                  #
                </th>
                {Array.from({ length: colCount }, (_, colIdx) => {
                  const colW = activeSheet.colWidths?.[colIdx]
                  return (
                  <th
                    key={colIdx}
                    className="sticky top-0 z-10 min-w-[82px] border-r border-b px-2.5 py-1.5 text-center text-[10px] font-medium last:border-r-0"
                    style={{
                      width: colW ? `${colW}px` : undefined,
                      minWidth: colW ? `${Math.min(colW, 240)}px` : undefined,
                      borderColor: 'var(--border-subtle)',
                      background: 'color-mix(in srgb, var(--bg-secondary) 72%, var(--card-bg))',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {columnIndexToLetter(colIdx)}
                  </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {activeSheet.rows.map((row, rowIdx) => {
                const isHeaderRow = rowIdx === 0
                const isEvenData = rowIdx > 0 && rowIdx % 2 === 0
                return (
                  <tr key={rowIdx} className="transition-colors hover:bg-[var(--hover-overlay)]">
                    <td
                      className="sticky left-0 z-10 border-r border-b px-1.5 py-1.5 text-center text-[10px] tabular-nums"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        background: 'color-mix(in srgb, var(--bg-secondary) 72%, var(--card-bg))',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {rowIdx + 1}
                    </td>
                    {Array.from({ length: colCount }, (_, colIdx) => {
                      const cellKey = `${rowIdx}:${colIdx}`
                      if (mergeMaps.hidden.has(cellKey)) return null
                      const span = mergeMaps.spans.get(cellKey)
                      const selected = isCellInRange(rowIdx, colIdx, range)
                      const value = row[colIdx] ?? ''
                      const cellStyle = activeSheet.cellStyles?.[cellKey]
                      const formula = cellStyle?.isFormula
                      const isEditing = editing?.row === rowIdx && editing.col === colIdx
                      const numeric = !isHeaderRow && !cellStyle?.align && isNumericCell(value)
                      const shadows: string[] = []
                      if (selected && bounds) {
                        if (rowIdx === bounds.minRow) shadows.push('inset 0 1.5px 0 0 var(--accent)')
                        if (rowIdx === bounds.maxRow) shadows.push('inset 0 -1.5px 0 0 var(--accent)')
                        if (colIdx === bounds.minCol) shadows.push('inset 1.5px 0 0 0 var(--accent)')
                        if (colIdx === bounds.maxCol) shadows.push('inset -1.5px 0 0 0 var(--accent)')
                      }
                      const rowBg = isHeaderRow
                        ? 'color-mix(in srgb, var(--bg-secondary) 46%, var(--card-bg))'
                        : isEvenData
                          ? 'color-mix(in srgb, var(--bg-secondary) 22%, var(--card-bg))'
                          : undefined
                      const resolvedBg = selected
                        ? 'color-mix(in srgb, var(--accent) 12%, var(--card-bg))'
                        : cellStyle?.bgColor
                          ? `color-mix(in srgb, ${cellStyle.bgColor} 32%, var(--card-bg))`
                          : rowBg
                      const pins = cellPins.get(cellKey)
                      return (
                        <td
                          key={colIdx}
                          rowSpan={span?.rowSpan}
                          colSpan={span?.colSpan}
                          data-cell={`${columnIndexToLetter(colIdx)}${rowIdx + 1}`}
                          data-selected={selected ? 'true' : undefined}
                          onDoubleClick={() => {
                            if (activeSheet.editable && !formula) setEditing({ row: rowIdx, col: colIdx, value })
                          }}
                          onMouseDown={(event) => {
                            if (event.button !== 0) return
                            if (event.shiftKey && range) {
                              setRange({ start: range.start, end: { row: rowIdx, col: colIdx } })
                            } else {
                              setRange({ start: { row: rowIdx, col: colIdx }, end: { row: rowIdx, col: colIdx } })
                              setDragging(true)
                            }
                          }}
                          onMouseEnter={() => {
                            if (!dragging) return
                            setRange((prev) => prev ? { start: prev.start, end: { row: rowIdx, col: colIdx } } : null)
                          }}
                          className={`relative max-w-[260px] cursor-cell truncate border-r border-b px-2.5 py-1.5 transition-colors last:border-r-0 ${isHeaderRow || cellStyle?.bold ? 'font-medium' : ''} ${cellStyle?.italic ? 'italic' : ''} ${numeric ? 'text-right tabular-nums' : ''}`}
                          style={{
                            borderColor: 'color-mix(in srgb, var(--border-subtle) 85%, transparent)',
                            background: resolvedBg,
                            color: selected ? 'var(--accent-fg)' : 'var(--text-primary)',
                            textAlign: cellStyle?.align ?? undefined,
                            verticalAlign: cellStyle?.vAlign ?? undefined,
                            boxShadow: shadows.length > 0 ? shadows.join(', ') : undefined,
                          }}
                          title={formula ? `公式（只读保护）：${cellStyle?.formula || ''}` : value}
                        >
                          {isEditing ? (
                            <TextField
                              appearance="embedded"
                              aria-label="编辑单元格"
                              autoFocus
                              value={editing.value}
                              className="w-full min-w-[70px] !p-0 !text-inherit"
                              onChange={(event: ChangeEvent<HTMLInputElement>) => setEditing((current) => current ? { ...current, value: event.target.value } : current)}
                              onBlur={() => commitCell(rowIdx, colIdx, editing.value)}
                              onKeyDown={(event: ReactKeyboardEvent<HTMLInputElement>) => {
                                if (event.key === 'Enter') commitCell(rowIdx, colIdx, editing.value)
                                if (event.key === 'Escape') setEditing(null)
                              }}
                            />
                          ) : value}
                          {pins && pins.length > 0 && (
                            <div className="pointer-events-auto absolute right-0.5 top-0.5 z-10 flex gap-0.5">
                              {pins.map((pin) => {
                                const isActivePin = pin.id === activeAnnotationId
                                return (
                                  <ActionButton
                                    key={pin.id}
                                    type="button"
                                    variant="plain"
                                    size="sm"
                                    data-testid={`spreadsheet-annotation-pin-${pin.num}`}
                                    title={`#${pin.num}：${pin.comment}`}
                                    aria-label={`查看批注 #${pin.num}：${pin.comment}`}
                                    className="!h-[18px] !min-h-[18px] !w-[18px] !min-w-[18px] !rounded-full !border-0 !p-0 !text-[10.5px] font-bold transition-transform hover:scale-110"
                                    style={{
                                      background: 'var(--accent-emphasis)',
                                      color: 'var(--bg-primary)',
                                      boxShadow: isActivePin
                                        ? '0 0 0 1.5px var(--card-bg), 0 0 0 3px color-mix(in srgb, var(--accent) 42%, transparent)'
                                        : '0 0 0 1.5px var(--card-bg), 0 1px 4px color-mix(in srgb, var(--accent-emphasis) 35%, transparent)',
                                      transform: isActivePin ? 'scale(1.12)' : undefined,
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
                                )
                              })}
                            </div>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {(onSendToChat || onQueueAnnotation) && !isEmptySheet && activeSheet && (
        <AnnotationBar
          testId="spreadsheet-annotation-bar"
          filePath={filePath}
          anchorLabel={anchorLabel}
          anchorRect={selectionRect}
          selectionActive={Boolean(range && !dragging)}
          excerpt={excerpt}
          emptyHint="点击单元格或拖拽框选区域（支持 Shift 扩选），即可针对该区域写批注发送到对话"
          placeholder="例如：帮我核对这几行公式或异常值…"
          onClearAnchor={() => setRange(null)}
          onAddToQueue={onQueueAnnotation ? (comment) => {
            if (!range || !anchorLabel || !activeSheet) return
            onQueueAnnotation({
              filePath,
              anchorLabel,
              excerpt,
              comment,
              formattedText: formatSpreadsheetAnnotation({
                filePath,
                sheetName: activeSheet.name,
                range,
                rows: activeSheet.rows,
                comment,
              }),
            })
          } : undefined}
          onSubmit={(comment) => {
            if (!range || !activeSheet) return
            onSendToChat?.(formatSpreadsheetAnnotation({
              filePath,
              sheetName: activeSheet.name,
              range,
              rows: activeSheet.rows,
              comment,
            }))
          }}
        />
      )}
      {saveError && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--danger)' }}>
          <span>{saveError}</span>
          <IconButton label="关闭保存错误" size={24} onClick={() => setSaveError(null)}>
            <X size={12} />
          </IconButton>
        </div>
      )}
    </div>
  )
}
