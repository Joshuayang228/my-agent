import { useRef, useState } from 'react'
import { GripVertical, X } from 'lucide-react'
import type { ModelRouteProfile, ModelRoutePurpose } from '../../shared/types'
import { IconButton } from '../foundation/IconButton'
import { SelectField } from '../foundation/SelectField'
import { SettingCard, SettingSwitch } from './SettingsFields'

type ModelOption = { value: string; label: string }
type RoutePurpose = { id: ModelRoutePurpose; label: string; description: string }

/**
 * 背景：正式用途安排与候选重复维护布局，已确认的密度和操作语义未可靠回流。
 * 意图：共享纯展示组合，沿用 Foundation 控件；持久化或内存实验由调用方负责。
 * 约束：不读取 IPC，不猜用途能力；所有操作槽固定尺寸，保存失败由调用方保留原列表；仅左侧拖拽手柄可触发排序。
 */
export function ModelUsageArrangements({ purposes, routes, options, routeLabel, onAdd, onToggle, onMove, onReorder, onRemove, testIdPrefix = 'settings', disabled = false }: {
  purposes: readonly RoutePurpose[]
  routes: readonly ModelRouteProfile[]
  options: readonly ModelOption[]
  routeLabel: (route: ModelRouteProfile) => string
  onAdd: (purpose: ModelRoutePurpose, value: string) => void
  onToggle: (route: ModelRouteProfile) => void
  onMove?: (purpose: ModelRoutePurpose, index: number, direction: -1 | 1) => void
  onReorder?: (purpose: ModelRoutePurpose, fromIndex: number, toIndex: number) => void
  onRemove: (route: ModelRouteProfile) => void
  testIdPrefix?: string
  disabled?: boolean
}) {
  const dragArmedRef = useRef<{ purpose: ModelRoutePurpose; index: number } | null>(null)
  const [dragging, setDragging] = useState<{ purpose: ModelRoutePurpose; index: number } | null>(null)
  const [dragOver, setDragOver] = useState<{ purpose: ModelRoutePurpose; index: number } | null>(null)

  const commitReorder = (purpose: ModelRoutePurpose, fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return
    if (onReorder) {
      onReorder(purpose, fromIndex, toIndex)
      return
    }
    if (!onMove) return
    const step = toIndex > fromIndex ? 1 : -1
    for (let cursor = fromIndex; cursor !== toIndex; cursor += step) {
      onMove(purpose, cursor, step as -1 | 1)
    }
  }

  return <div className="space-y-3">
    <div className="px-0.5">
      <h3 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>用途模型配置</h3>
    </div>
    <SettingCard testId={`${testIdPrefix}-model-current`}>
      <div className="space-y-4">{purposes.map((purpose, purposeIndex) => {
        const items = routes.filter(route => route.purpose === purpose.id)
        return <section key={purpose.id} className={purposeIndex > 0 ? 'border-t pt-4' : undefined} style={purposeIndex > 0 ? { borderColor: 'var(--border-subtle)' } : undefined} data-testid={`${testIdPrefix}-route-${purpose.id}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>{purpose.label}</div>
              <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>{purpose.description}</div>
            </div>
            <SelectField aria-label={`添加${purpose.label}模型`} value="" disabled={disabled} onChange={event => onAdd(purpose.id, event.target.value)} className="max-w-[13rem] text-[12px]">
              <option value="">添加模型</option>
              {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </SelectField>
          </div>
          {items.length === 0
            ? <div className="mt-3 rounded-[var(--radius-md)] px-3 py-2.5 text-[12px]" style={{ background: 'var(--bg-secondary)', color: 'var(--text-muted)' }}>尚未安排模型</div>
            : <div className="mt-3 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-md)] border" style={{ borderColor: 'var(--border-subtle)' }}>{items.map((route, index) => {
              const label = routeLabel(route)
              const canDrag = !disabled && items.length > 1
              const isDragging = dragging?.purpose === purpose.id && dragging.index === index
              const isOver = dragOver?.purpose === purpose.id && dragOver.index === index && !isDragging
              return <div
                key={JSON.stringify([route.connectionId, route.model])}
                data-model-route-row
                draggable={canDrag}
                onDragStart={(event) => {
                  const armed = dragArmedRef.current
                  if (!canDrag || armed?.purpose !== purpose.id || armed.index !== index) {
                    event.preventDefault()
                    return
                  }
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData('text/plain', `${purpose.id}:${index}`)
                  setDragging({ purpose: purpose.id, index })
                  setDragOver({ purpose: purpose.id, index })
                }}
                onDragOver={(event) => {
                  if (!dragging || dragging.purpose !== purpose.id) return
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'move'
                  if (dragOver?.purpose !== purpose.id || dragOver.index !== index) {
                    setDragOver({ purpose: purpose.id, index })
                  }
                }}
                onDrop={(event) => {
                  if (!dragging || dragging.purpose !== purpose.id) return
                  event.preventDefault()
                  commitReorder(purpose.id, dragging.index, index)
                  dragArmedRef.current = null
                  setDragging(null)
                  setDragOver(null)
                }}
                onDragEnd={() => {
                  dragArmedRef.current = null
                  setDragging(null)
                  setDragOver(null)
                }}
                className="flex min-w-0 items-center gap-2 px-2.5 py-2 transition"
                style={{
                  borderColor: 'var(--border-subtle)',
                  opacity: isDragging ? 0.45 : route.enabled ? 1 : 0.58,
                  background: isOver ? 'var(--accent-subtle)' : undefined,
                }}
              >
                <span
                  data-drag-handle
                  aria-label={canDrag ? `拖动排序 ${label}` : undefined}
                  title={canDrag ? '拖动调整优先级' : undefined}
                  onPointerDown={() => {
                    if (canDrag) dragArmedRef.current = { purpose: purpose.id, index }
                  }}
                  onMouseDown={() => {
                    if (canDrag) dragArmedRef.current = { purpose: purpose.id, index }
                  }}
                  onPointerUp={() => {
                    if (!dragging) dragArmedRef.current = null
                  }}
                  className={`inline-flex shrink-0 items-center justify-center rounded p-1 ${canDrag ? 'cursor-grab hover:bg-[var(--hover-overlay)] active:cursor-grabbing' : 'opacity-35'}`}
                  style={{ color: 'var(--text-muted)' }}
                >
                  <GripVertical size={14} aria-hidden="true" />
                </span>
                <span className="w-4 shrink-0 text-center text-[12px] font-semibold" style={{ color: 'var(--accent-fg)' }}>{index + 1}</span>
                <span className="min-w-0 flex-1 truncate text-[12.5px]" title={label} style={{ color: 'var(--text-primary)' }}>{label}</span>
                <SettingSwitch compact checked={route.enabled} label={`${label}${route.enabled ? '已启用' : '已停用'}`} description="" onChange={() => onToggle(route)} disabled={disabled} testId={`${testIdPrefix}-route-toggle-${purpose.id}-${route.connectionId}-${route.model}`} />
                <IconButton label={`移除 ${label}`} disabled={disabled} onClick={() => onRemove(route)}><X size={13} style={{ color: 'var(--danger)' }} /></IconButton>
              </div>
            })}</div>}
        </section>
      })}</div>
    </SettingCard>
  </div>
}
