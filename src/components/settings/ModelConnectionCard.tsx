import { useEffect, useRef, type ChangeEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Check, LoaderCircle, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import { IconButton } from '../foundation/IconButton'
import { InlineNotice } from '../foundation/InlineNotice'
import { SelectField } from '../foundation/SelectField'
import { TextField } from '../foundation/TextField'
import { SettingSwitch } from './SettingsFields'

type RequestState = 'idle' | 'loading' | 'success' | 'error' | 'unsupported'
type Model = { id: string; enabled: boolean }

/**
 * 背景：连接卡片原先顶栏拥挤、「获取已有模型」与模型清单错位、删除图标常驻刺红，且点击编辑会卸载整张卡片导致焦点掉回页面顶部。
 * 意图：保留三列元信息，将「获取已有模型」收归模型清单旁、降噪删除图标、统一底部添加行，并改为卡内原位展开编辑（保留顶栏与下方清单上下文）。
 * 约束：不读取 IPC 或真实密钥；请求状态不得改变操作按钮尺寸；退出编辑时用 preventScroll 将焦点还回当前卡片的编辑按钮。
 */
export function ModelConnectionCard({ id, name, providerLabel, custom = false, enabled = true, baseUrl, credentialLabel, hasApiKey, models, draft, onDraftChange, onSubmitModel, onAddModel, onToggleModel, onRemoveModel, onEdit, onDelete, onTest, onFetch, testState = 'idle', testMessage, fetchState = 'idle', fetchMessage, fetchRetryable = true, fetchedModels = [], busy = false, editing, editingTestId, testIdPrefix = 'settings' }: {
  id: string; name: string; sourceLabel?: string; providerLabel: string; custom?: boolean; enabled?: boolean
  baseUrl: string; credentialLabel: string; hasApiKey: boolean; models: readonly Model[]
  draft: string; onDraftChange: (value: string) => void; onSubmitModel: () => void
  onAddModel: (model: string) => void; onToggleModel: (model: Model) => void; onRemoveModel: (model: string) => void
  onEdit: () => void; onDelete?: () => void; onTest: () => void; onFetch: () => void
  testState?: 'idle' | 'testing' | 'success' | 'error'; testMessage?: string
  fetchState?: RequestState; fetchMessage?: string; fetchRetryable?: boolean; fetchedModels?: readonly string[]
  busy?: boolean; editing?: ReactNode; editingTestId?: string; testIdPrefix?: string
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const wasEditingRef = useRef(Boolean(editing))
  useEffect(() => {
    const isEditing = Boolean(editing)
    if (wasEditingRef.current && !isEditing) {
      const editBtn = cardRef.current?.querySelector<HTMLButtonElement>(`[data-testid="${testIdPrefix}-edit-connection-${id}"]`)
      editBtn?.focus({ preventScroll: true })
    }
    wasEditingRef.current = isEditing
  }, [editing, id, testIdPrefix])

  const duplicate = models.some(model => model.id === draft.trim())
  const statusColor = testState === 'success' ? 'var(--success)' : testState === 'error' ? 'var(--danger)' : 'var(--text-muted)'
  const isEditing = Boolean(editing)

  return <div ref={cardRef} className="min-w-0 rounded-[var(--radius-lg)] border" style={{ borderColor: isEditing ? 'color-mix(in srgb, var(--accent) 45%, var(--border-subtle))' : 'var(--border-subtle)', background: 'var(--card-bg)' }} data-testid={`${testIdPrefix}-model-profile-${id}`}>
    <div className="flex flex-wrap items-center gap-2 px-4 py-3" data-testid={`${testIdPrefix}-connection-header-${id}`}>
      <div className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: statusColor }} role="img" aria-label={testState === 'success' ? '连接测试通过' : testState === 'error' ? '连接测试失败' : testState === 'testing' ? '正在测试连接' : '尚未测试'} />
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="truncate text-[13.5px] font-medium" title={name} style={{ color: 'var(--text-primary)' }}>{name}</div>
          {!enabled && <span className="shrink-0 rounded-full border px-2 py-0.5 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>已停用</span>}
          {isEditing && <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }}>编辑中</span>}
        </div>
      </div>
      {!isEditing && (
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <ActionButton size="sm" className="h-8 min-h-0 w-[90px] shrink-0 gap-1 px-2 text-[11.5px]" disabled={busy || testState === 'testing'} onClick={onTest} aria-label={testState === 'testing' ? `正在测试 ${name}` : `测试连接 ${name}`} data-testid={`${testIdPrefix}-test-connection-${id}`}>
            {testState === 'testing' ? <LoaderCircle size={12} className="animate-spin" /> : <Check size={12} />}{testState === 'testing' ? '正在测试' : '测试连接'}
          </ActionButton>
          <IconButton size={32} label={`编辑连接 ${name}`} disabled={busy} onClick={onEdit} className="text-[var(--text-secondary)] hover:bg-[var(--hover-overlay)] hover:text-[var(--text-primary)]" data-testid={`${testIdPrefix}-edit-connection-${id}`}><Pencil size={13} /></IconButton>
          {onDelete && <IconButton size={32} label={`删除 ${name}`} disabled={busy} onClick={onDelete} className="text-[var(--text-muted)] hover:bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] hover:text-[var(--danger)]"><Trash2 size={13} /></IconButton>}
        </div>
      )}
    </div>

    {isEditing ? (
      <div className="border-t px-4 py-4" style={{ borderColor: 'var(--border-subtle)' }} data-testid={editingTestId}>
        {editing}
      </div>
    ) : (
      <div className="border-t px-4 py-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="grid gap-3 text-[12px] sm:grid-cols-3">
          <div className="min-w-0"><span style={{ color: 'var(--text-muted)' }}>{custom ? '适配器' : '服务入口'}</span><div className="mt-1 truncate font-medium" title={providerLabel} style={{ color: 'var(--text-secondary)' }}>{providerLabel}</div></div>
          <div className="min-w-0"><span style={{ color: 'var(--text-muted)' }}>Base URL</span><div className="mt-1 truncate font-mono text-[11.5px]" title={baseUrl} style={{ color: 'var(--text-secondary)' }}>{baseUrl}</div></div>
          <div><span style={{ color: 'var(--text-muted)' }}>密钥状态</span><div className="mt-1 font-medium" style={{ color: hasApiKey ? 'var(--success)' : credentialLabel === '未配置' ? 'var(--danger)' : 'var(--text-secondary)' }}>{credentialLabel}</div></div>
        </div>
        {testState !== 'idle' && <div role="status" className="mt-2.5 break-words text-[12px]" style={{ color: statusColor }}>{testMessage || (testState === 'success' ? '连接测试通过' : testState === 'testing' ? '正在测试连接…' : '连接测试失败，请检查地址和凭据后重试。')}</div>}
      </div>
    )}

    <div className={`border-t px-4 py-3.5 transition-opacity ${isEditing ? 'pointer-events-none select-none opacity-45' : ''}`} style={{ borderColor: 'var(--border-subtle)' }} aria-hidden={isEditing || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[12.5px] font-medium" style={{ color: 'var(--text-primary)' }}>模型清单 · {models.length} 个</div>
        <ActionButton size="sm" className="h-8 min-h-0 w-[114px] shrink-0 gap-1 px-2 text-[11.5px]" disabled={busy || isEditing || fetchState === 'loading'} onClick={onFetch} aria-label={fetchState === 'loading' ? `正在获取 ${name} 的模型` : `获取 ${name} 已有模型`} data-testid={`${testIdPrefix}-fetch-models-${id}`}><RefreshCw size={12} className={fetchState === 'loading' ? 'animate-spin' : ''} />{fetchState === 'loading' ? '正在获取…' : '获取已有模型'}</ActionButton>
      </div>
      <div className="mt-2.5">
        {models.length === 0
          ? <div className="rounded-[var(--radius-md)] border border-dashed px-3 py-3 text-[12px]" style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}>这个连接还没有添加模型。</div>
          : <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-md)]" style={{ background: 'color-mix(in srgb, var(--bg-secondary) 55%, transparent)', borderColor: 'var(--border-subtle)' }}>
            {models.map(model => <div key={model.id} data-connection-model-row className="group flex min-w-0 items-center gap-3 px-3 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="min-w-0 flex-1 truncate font-mono text-[12px]" title={model.id} style={{ color: model.enabled ? 'var(--text-primary)' : 'var(--text-muted)' }}>{model.id}</span>
              <SettingSwitch compact checked={model.enabled} label={`${model.id}${model.enabled ? '已启用' : '未启用'}`} description="" disabled={busy || isEditing} onChange={() => onToggleModel(model)} testId={`${testIdPrefix}-model-toggle-${id}-${model.id}`} />
              <IconButton label={`移除模型 ${model.id}`} disabled={busy || isEditing} onClick={() => onRemoveModel(model.id)} className="text-[var(--text-muted)] opacity-45 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] hover:text-[var(--danger)]"><Trash2 size={13} /></IconButton>
            </div>)}
          </div>}
      </div>
      <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2 sm:flex-nowrap">
        <TextField aria-label={`手动添加模型 ${name}`} value={draft} disabled={busy || isEditing} onChange={(event: ChangeEvent<HTMLInputElement>) => onDraftChange(event.target.value)} onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); onSubmitModel() } }} placeholder="填写模型 ID" className="theme-input h-8 min-w-[10rem] flex-1 rounded-[var(--radius-md)] bg-[var(--bg-secondary)] px-3 text-[12px] ring-1 ring-[var(--input-border)]" />
        <IconButton size={32} label="手动添加模型" disabled={busy || isEditing || !draft.trim() || duplicate} onClick={onSubmitModel} className="rounded-[var(--radius-md)] border text-[var(--text-secondary)] hover:bg-[var(--hover-overlay)] hover:text-[var(--text-primary)] disabled:opacity-40" style={{ borderColor: 'var(--border-subtle)' }}><Plus size={14} /></IconButton>
        {fetchState === 'success' && fetchedModels.length > 0 && (
          <SelectField
            aria-label={`从已获取的模型中选择 ${name}`}
            value=""
            disabled={busy || isEditing}
            data-testid={`${testIdPrefix}-fetched-models-${id}`}
            className="h-8 w-full rounded-[var(--radius-md)] text-[12px] sm:w-52"
            onChange={(event) => {
              const chosen = event.target.value
              if (chosen) onAddModel(chosen)
            }}
          >
            <option value="">{`从已获取模型中添加 (${fetchedModels.length})`}</option>
            {fetchedModels.map(modelId => {
              const alreadyAdded = models.some(model => model.id === modelId)
              return <option key={modelId} value={modelId} disabled={alreadyAdded}>
                {alreadyAdded ? `${modelId}（已添加）` : modelId}
              </option>
            })}
          </SelectField>
        )}
      </div>
      {duplicate && <div role="status" className="mt-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>这个模型已在清单中。</div>}
      {fetchState === 'success' && fetchedModels.length === 0 && <div role="status" className="mt-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>没有获取到模型，可手动添加模型 ID。</div>}
      {(fetchState === 'error' || fetchState === 'unsupported') && (
        <InlineNotice
          tone={fetchState === 'error' ? 'danger' : 'info'}
          role="status"
          className="mt-3"
          action={fetchState === 'error' && fetchRetryable ? (
            <ActionButton size="sm" disabled={busy || isEditing} onClick={onFetch}>重试</ActionButton>
          ) : undefined}
        >
          {fetchMessage || (fetchState === 'error' ? '获取失败：请检查 Base URL 和连接凭据；仍可手动添加模型。' : '这个连接暂不提供模型列表；请手动添加模型 ID。')}
        </InlineNotice>
      )}
    </div>
  </div>
}
