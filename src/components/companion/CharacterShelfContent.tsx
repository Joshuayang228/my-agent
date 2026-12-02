import type { ReactNode } from 'react'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { CompanionAvatar } from '../CompanionAvatar'
import { ActionButton } from '../foundation/ActionButton'
import { IconButton } from '../foundation/IconButton'
import { EmptyState } from '../foundation/EmptyState'
import { ErrorState } from '../foundation/ErrorState'

export interface ShelfCharacter {
  id: string
  name: string
  description: string
  avatarDataUrl?: string | null
  themeColor?: string | null
}

/**
 * 背景：角色架候选与正式页曾分别维护卡片，已确认的排列和身份标记没有进入产品。
 * 设计意图：仅共享卡片与状态，真实读取 / 切角由容器负责，样张只提供隔离角色。
 * 关键约束：标记始终占位，hover 不改变卡片几何；长名称换行，操作按钮复用 Foundation，不读取 IPC。
 */
export function CharacterShelfContent({ characters, activeId, switchingId, loading = false, error, onSelect, onRefresh, onClose, toolbar, optionTestIdPrefix = 'character-option' }: {
  characters: readonly ShelfCharacter[]
  activeId: string
  switchingId?: string | null
  loading?: boolean
  error?: string
  onSelect: (id: string) => void
  onRefresh?: () => void
  onClose?: () => void
  toolbar?: ReactNode
  optionTestIdPrefix?: string
}) {
  return <section data-testid="character-shelf-content" className="min-w-0 space-y-5">
    <header className="space-y-2">
      {onClose && (
        <div>
          <ActionButton variant="plain" onClick={onClose} aria-label="关闭角色架" className="-ml-2 gap-1.5 px-2 text-[12.5px]">
            <ArrowLeft size={14} aria-hidden="true" />
            返回
          </ActionButton>
        </div>
      )}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-[20px] font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>角色架</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>切换当前生活世界的主角，对话与朋友圈将同步跟随。</p>
        </div>
        {onRefresh && (
          <IconButton label="刷新角色架" disabled={loading || !!switchingId} onClick={onRefresh} className="shrink-0 border" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </IconButton>
        )}
      </div>
    </header>
    {toolbar}
    {error && <ErrorState title="角色读取失败" description={error} action={onRefresh && <ActionButton onClick={onRefresh} disabled={loading || !!switchingId}>重新读取</ActionButton>} />}
    {loading && <p role="status" className="text-[12px]" style={{ color: 'var(--text-muted)' }}>正在读取角色…</p>}
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      {characters.map(character => {
        const active = character.id === activeId
        const switching = switchingId === character.id
        return <ActionButton key={character.id} onClick={() => onSelect(character.id)} aria-pressed={active}
          disabled={loading || !!switchingId} data-testid={optionTestIdPrefix + '-' + character.id}
          className="min-w-0 !items-start !justify-start !rounded-[var(--radius-lg)] !p-4 text-left"
          style={{ borderColor: active ? 'var(--accent)' : 'var(--border-subtle)', background: active ? 'var(--accent-subtle)' : 'var(--card-bg)' }}>
          <span className="flex w-full min-w-0 items-start gap-3">
            <CompanionAvatar src={character.avatarDataUrl} name={character.name} size="md" framed themeColor={character.themeColor} className="shrink-0" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <span className="flex items-start justify-between gap-2">
                <span className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>{character.name}</span>
                <span className={'w-16 shrink-0 rounded-full px-2 py-0.5 text-center text-[11px] font-medium ' + (!active && !switching ? 'invisible' : '')}
                  style={{ background: 'var(--card-bg)', color: 'var(--accent-fg)' }}>{switching ? '切换中…' : '当前主角'}</span>
              </span>
              <span className="mt-1 block text-[12px] leading-5" style={{ color: 'var(--text-muted)' }}>{character.description || '暂无简介'}</span>
            </span>
          </span>
        </ActionButton>
      })}
    </div>
    {!characters.length && !loading && !error && <EmptyState title="暂无可用主角" description="创建或连接一个角色后，这里会显示可切换的生活世界。" />}
  </section>
}
