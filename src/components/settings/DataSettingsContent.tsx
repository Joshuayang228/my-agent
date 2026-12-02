import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Download, FolderOpen, HardDrive, LockKeyhole, RotateCw, Save, Trash2, Upload } from 'lucide-react'
import type { StorageCleanupCategory, StorageCleanupResult, StorageOverview } from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { CheckboxField } from '../foundation/CheckboxField'
import { IconButton } from '../foundation/IconButton'
import { SettingCard, SettingRow, SettingsPageHeader } from './SettingsFields'
import { LAYOUT_CLASSES } from '../../shared/content-layout'

export type DataSettingsAction = 'export' | 'import'
export interface DataSettingsFeedback {
  message: string
  error?: boolean
}

interface DataSettingsContentProps {
  onAction: (action: DataSettingsAction) => Promise<DataSettingsFeedback | null>
  onOpenDataDir?: () => void
  storageOverview?: StorageOverview | null
  storageLoading?: boolean
  onRefreshStorage?: () => void
  onClearStorage?: (categories: StorageCleanupCategory[]) => Promise<StorageCleanupResult | null>
  testIdPrefix?: string
  activeAction?: DataSettingsAction | null
  showHeader?: boolean
}

function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

/**
 * 数据备份与本地缓存管理入口需要在正式页与候选保持同一交互，但不能把真实 IPC 带入样张。
 * 因此调用方只注入操作，组件统一反馈与同步锁；卸载后仅忽略结果，不声称取消主进程操作。
 * 锁必须在 await 前建立，取消不报错，异常不可展示内部路径或异常正文。
 */
export function DataSettingsContent({
  onAction,
  onOpenDataDir,
  storageOverview,
  storageLoading = false,
  onRefreshStorage,
  onClearStorage,
  testIdPrefix = '',
  activeAction = null,
  showHeader = true,
}: DataSettingsContentProps) {
  const [busy, setBusy] = useState<DataSettingsAction | null>(null)
  const [feedback, setFeedback] = useState<DataSettingsFeedback | null>(null)
  const [selectedCategories, setSelectedCategories] = useState<Set<StorageCleanupCategory>>(new Set())
  const selectionTouched = useRef(false)
  const [confirmingClear, setConfirmingClear] = useState(false)
  const [clearingStorage, setClearingStorage] = useState(false)
  const [cleanFeedback, setCleanFeedback] = useState<DataSettingsFeedback | null>(null)
  const locked = useRef(false)
  const generation = useRef(0)
  const pending = busy ?? activeAction
  useEffect(() => () => { generation.current += 1 }, [])

  useEffect(() => {
    const categories = storageOverview?.categories
    if (!categories?.length) return
    if (!selectionTouched.current) {
      setSelectedCategories(new Set(categories.filter((item) => item.count > 0).map((item) => item.id)))
      return
    }
    const valid = new Set(categories.map((item) => item.id))
    setSelectedCategories((prev) => new Set([...prev].filter((id) => valid.has(id))))
  }, [storageOverview])

  const run = async (action: DataSettingsAction) => {
    if (locked.current || activeAction) return
    locked.current = true
    const request = generation.current
    setBusy(action)
    setFeedback(null)
    try {
      const result = await onAction(action)
      if (request === generation.current) setFeedback(result)
    } catch {
      if (request === generation.current) setFeedback({ error: true, message: `${action === 'export' ? '导出' : '导入'}失败，请重试。` })
    } finally {
      if (request === generation.current) {
        locked.current = false
        setBusy(null)
      }
    }
  }

  const categories = storageOverview?.categories ?? []
  const selectedList = categories.filter((item) => selectedCategories.has(item.id)).map((item) => item.id)
  const allSelected = categories.length > 0 && selectedList.length === categories.length

  const toggleCategory = (id: StorageCleanupCategory, checked: boolean) => {
    selectionTouched.current = true
    setConfirmingClear(false)
    setCleanFeedback(null)
    setSelectedCategories((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const toggleAllCategories = () => {
    selectionTouched.current = true
    setConfirmingClear(false)
    setCleanFeedback(null)
    if (allSelected) setSelectedCategories(new Set())
    else setSelectedCategories(new Set(categories.map((item) => item.id)))
  }

  const handleConfirmClear = async () => {
    if (!onClearStorage || clearingStorage || selectedList.length === 0) return
    const request = generation.current
    setClearingStorage(true)
    setCleanFeedback(null)
    try {
      const result = await onClearStorage(selectedList)
      if (request !== generation.current) return
      setConfirmingClear(false)
      if (!result) return
      if (!result.ok) {
        setCleanFeedback({ error: true, message: result.error || '缓存清理失败，请重试。' })
        return
      }
      selectionTouched.current = false
      const freedText = result.freedBytes > 0 ? `，释放约 ${formatStorageBytes(result.freedBytes)}` : ''
      setCleanFeedback({
        message: `清理完成：已清除 ${result.deletedRows} 条记录${freedText}。`,
      })
    } catch {
      if (request === generation.current) {
        setConfirmingClear(false)
        setCleanFeedback({ error: true, message: '缓存清理失败，请重试。' })
      }
    } finally {
      if (request === generation.current) setClearingStorage(false)
    }
  }

  const showStorageSection = storageOverview !== undefined || storageLoading || onClearStorage !== undefined

  return <div className={LAYOUT_CLASSES.section} data-testid={`${testIdPrefix}section-data`}>
    {showHeader && <SettingsPageHeader title="数据与隐私" />}
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {(['export', 'import'] as const).map(action => {
          const Icon = action === 'export' ? Upload : Download
          return <ActionButton key={action} disabled={pending !== null} aria-busy={pending === action}
            onClick={() => { void run(action) }} data-testid={`${testIdPrefix}${action}`}
            className="w-full min-w-0 gap-3 text-left" style={{ minHeight: 54, padding: '12px 16px', justifyContent: 'space-between', borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-lg)', background: 'var(--card-bg)' }}>
            <span className="flex min-w-0 items-center gap-3"><Icon size={16} className="shrink-0" style={{ color: 'var(--accent-fg)' }} aria-hidden="true" /><span className="text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>{action === 'export' ? '导出数据' : '导入数据'}</span></span><ChevronRight size={14} className="shrink-0" aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
          </ActionButton>
        })}
      </div>
      {pending && <p className="px-0.5 text-[12px]" role="status" style={{ color: 'var(--text-secondary)' }}>{pending === 'export' ? '正在导出，请完成文件选择…' : '正在导入，请完成文件选择…'}</p>}
      {feedback && <p className="rounded-[var(--radius-md)] px-3.5 py-2.5 text-[12px] leading-5" role={feedback.error ? 'alert' : 'status'} style={{ background: feedback.error ? 'color-mix(in srgb, var(--danger) 10%, transparent)' : 'var(--accent-subtle)', color: feedback.error ? 'var(--danger)' : 'var(--accent-fg)' }}>{feedback.message}</p>}
    </div>
    <SettingCard>
      <div className="grid gap-5 sm:grid-cols-2">
        <div><div className="mb-2.5 flex items-center gap-2 text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}><Save size={15} aria-hidden="true" style={{ color: 'var(--accent-fg)' }} />备份包含</div>
          <ul className="space-y-1.5 text-[12px] leading-5" style={{ color: 'var(--text-secondary)' }}><li>会话、消息与生成图片</li><li>记忆条目</li><li>普通模型与伙伴偏好</li><li>生活资产与播种标记</li><li>朋友圈历史、点赞与评论</li></ul></div>
        <div><div className="mb-2.5 flex items-center gap-2 text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}><LockKeyhole size={15} aria-hidden="true" style={{ color: 'var(--accent-fg)' }} />备份不包含</div>
          <ul className="space-y-1.5 text-[12px] leading-5" style={{ color: 'var(--text-secondary)' }}><li>API Key 和 MCP 密钥</li><li>权限规则与执行模式</li><li>本机项目路径</li></ul></div>
      </div>
      {onOpenDataDir && (
        <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <SettingRow label="本机数据目录" icon={<FolderOpen size={15} />}>
            <ActionButton onClick={onOpenDataDir} data-testid={`${testIdPrefix}open-data-dir`}>
              打开目录
            </ActionButton>
          </SettingRow>
        </div>
      )}
    </SettingCard>
    {showStorageSection && (
      <SettingCard data-testid={`${testIdPrefix}storage-maintenance`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
              <HardDrive size={15} aria-hidden="true" style={{ color: 'var(--accent-fg)' }} />
              <span>本地存储与缓存清理</span>
            </div>
            <p className="mt-1 text-[12px] leading-5" style={{ color: 'var(--text-secondary)' }}>
              {storageLoading && !storageOverview
                ? '正在统计本地存储占用…'
                : storageOverview
                  ? `数据库总占用 ${formatStorageBytes(storageOverview.databaseBytes)} · 可安全清理约 ${formatStorageBytes(storageOverview.cleanableBytes)}`
                  : '只清理调试日志与可重建索引，不影响会话记录、记忆与伙伴设定。'}
            </p>
          </div>
          {onRefreshStorage && (
            <IconButton
              label="刷新存储统计"
              disabled={storageLoading || clearingStorage}
              onClick={() => { setCleanFeedback(null); onRefreshStorage() }}
              data-testid={`${testIdPrefix}refresh-storage`}
            >
              <RotateCw size={14} className={storageLoading ? 'animate-spin' : ''} />
            </IconButton>
          )}
        </div>

        {categories.length > 0 && (
          <div className="mt-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <ActionButton
                variant="plain"
                size="sm"
                padding="none"
                disabled={clearingStorage}
                onClick={toggleAllCategories}
                style={{ color: 'var(--accent-fg)' }}
              >
                {allSelected ? '取消全选' : '全选'}
              </ActionButton>
              <span style={{ color: 'var(--text-muted)' }}>
                已选 {selectedList.length} / {categories.length} 项
              </span>
            </div>

            <div className="space-y-2">
              {categories.map((category) => {
                const checked = selectedCategories.has(category.id)
                return (
                  <label
                    key={category.id}
                    className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-md)] border px-3.5 py-2.5 transition-colors"
                    style={{
                      borderColor: checked ? 'color-mix(in srgb, var(--accent-fg) 35%, var(--border-subtle))' : 'var(--border-subtle)',
                      background: checked ? 'color-mix(in srgb, var(--accent-subtle) 45%, var(--card-bg))' : 'var(--bg-primary)',
                    }}
                  >
                    <span className="pt-0.5">
                      <CheckboxField
                        checked={checked}
                        disabled={clearingStorage}
                        onChange={(event) => toggleCategory(category.id, event.target.checked)}
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                          {category.label}
                        </span>
                        <Badge tone="neutral">
                          {category.count.toLocaleString('zh-CN')} 条 · {formatStorageBytes(category.estimatedBytes)}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[12px] leading-5" style={{ color: 'var(--text-secondary)' }}>
                        {category.description}
                      </p>
                    </div>
                  </label>
                )
              })}
            </div>
          </div>
        )}

        <div className="mt-4 space-y-2.5">
          {!confirmingClear ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                不会影响聊天记录、长期记忆、伙伴资产与配置。
              </span>
              <ActionButton
                variant="default"
                size="md"
                disabled={clearingStorage || selectedList.length === 0 || pending !== null}
                onClick={() => { setCleanFeedback(null); setConfirmingClear(true) }}
                data-testid={`${testIdPrefix}clear-cache-btn`}
                className="gap-1.5"
              >
                <Trash2 size={14} aria-hidden="true" />
                清理选中项
              </ActionButton>
            </div>
          ) : (
            <div
              className="rounded-[var(--radius-md)] border px-3.5 py-3"
              style={{
                borderColor: 'color-mix(in srgb, var(--danger) 35%, transparent)',
                background: 'color-mix(in srgb, var(--danger) 7%, transparent)',
              }}
            >
              <p className="text-[12.5px] leading-5" style={{ color: 'var(--text-primary)' }}>
                确认清理所选 {selectedList.length} 项？操作不可撤销，但不会影响聊天记录、长期记忆与伙伴设定。
              </p>
              <div className="mt-2.5 flex flex-wrap justify-end gap-2">
                <ActionButton
                  variant="default"
                  size="sm"
                  disabled={clearingStorage}
                  onClick={() => setConfirmingClear(false)}
                >
                  取消
                </ActionButton>
                <ActionButton
                  variant="solid"
                  tone="danger"
                  size="sm"
                  disabled={clearingStorage}
                  aria-busy={clearingStorage}
                  onClick={() => { void handleConfirmClear() }}
                  data-testid={`${testIdPrefix}confirm-clear-cache-btn`}
                >
                  {clearingStorage ? '清理中…' : '确认清理'}
                </ActionButton>
              </div>
            </div>
          )}

          {cleanFeedback && (
            <p
              className="rounded-[var(--radius-md)] px-3.5 py-2.5 text-[12px] leading-5"
              role={cleanFeedback.error ? 'alert' : 'status'}
              style={{
                background: cleanFeedback.error ? 'color-mix(in srgb, var(--danger) 10%, transparent)' : 'var(--accent-subtle)',
                color: cleanFeedback.error ? 'var(--danger)' : 'var(--accent-fg)',
              }}
            >
              {cleanFeedback.message}
            </p>
          )}
        </div>
      </SettingCard>
    )}
  </div>
}
