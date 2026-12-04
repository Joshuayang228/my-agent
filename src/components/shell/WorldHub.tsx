/**
 * 人物世界口袋 — 对齐 Alice `/moments`：一页多 tab，侧栏只留一个入口。
 */

import { useState, useEffect, createElement, type ReactNode } from 'react'
import { TabStrip } from '../foundation/TabStrip'
import { IconButton } from '../foundation/IconButton'
import { RefreshCw, X } from 'lucide-react'
import { getWorldSurfaceIcon } from '../../shared/icon-registry'
import { WorldJournalPanel } from '../world/WorldJournalPanel'
import { WorldKeepsakesPanel } from '../world/WorldKeepsakesPanel'
import { MomentsPanel, type MomentItem, type MomentsPreviewData } from '../MomentsPanel'
import { AssetsPanel } from '../AssetsPanel'
import { WorldContactsPanel } from '../world/WorldContactsPanel'
import { WorldDetailsPanel } from '../WorldDetailsPanel'
import { WorldProfileHeader, type WorldProfile } from '../world/WorldProfileHeader'
import type { ShellView } from './SecondaryNav'
import type { WorldAssetRecord } from '../world/WorldAssetEditor'
import type { CompanionTodayTimeline } from '../../shared/types'
import { layoutProfileStyle } from '../../shared/content-layout'

export type WorldTab = 'moments' | 'journal' | 'keepsakes' | 'assets' | 'cast' | 'wardrobe' | 'culture' | 'home' | 'footprints'

export type WorldTabDefinition = { id: WorldTab; label: string; icon: ReactNode }

const WORLD_TABS: WorldTabDefinition[] = [
  { id: 'moments', label: '朋友圈', icon: createElement(getWorldSurfaceIcon('moments'), { size: 15, strokeWidth: 1.65 }) },
  { id: 'journal', label: '日记', icon: createElement(getWorldSurfaceIcon('journal'), { size: 15, strokeWidth: 1.65 }) },
  { id: 'keepsakes', label: '礼物', icon: createElement(getWorldSurfaceIcon('keepsakes'), { size: 15, strokeWidth: 1.65 }) },
  { id: 'wardrobe', label: '衣柜', icon: createElement(getWorldSurfaceIcon('wardrobe'), { size: 15, strokeWidth: 1.65 }) },
  { id: 'culture', label: '文化角', icon: createElement(getWorldSurfaceIcon('culture'), { size: 15, strokeWidth: 1.65 }) },
  { id: 'home', label: '家居', icon: createElement(getWorldSurfaceIcon('home'), { size: 15, strokeWidth: 1.65 }) },
  { id: 'cast', label: '通讯录', icon: createElement(getWorldSurfaceIcon('cast'), { size: 15, strokeWidth: 1.65 }) },
  { id: 'footprints', label: '足迹', icon: createElement(getWorldSurfaceIcon('footprints'), { size: 15, strokeWidth: 1.65 }) },
]

export function isWorldView(view: ShellView): boolean {
  return view === 'world' || view === 'moments' || view === 'journal' || view === 'keepsakes' || view === 'assets' || view === 'cast' || view === 'wardrobe' || view === 'culture' || view === 'home' || view === 'footprints'
}

export function worldTabFromView(view: ShellView): WorldTab {
  if (view === 'assets') return 'wardrobe'
  if (view === 'cast' || view === 'moments' || view === 'journal' || view === 'keepsakes' || view === 'wardrobe' || view === 'culture' || view === 'home' || view === 'footprints') return view
  return 'moments'
}

export function WorldHub({
  tab,
  onTabChange,
  onClose,
  onOpenSession,
  onOpenShelf,
  recentByRole,
  momentsPreview,
  momentsAppearance,
  hideMomentsHeader,
  hideHeader,
  showSocialActions = false,
  compactClosedComposer = true,
  enableImagePreview = false,
  previewPanels,
  previewTabVariant,
  hiddenTabs = [],
  tabLabels,
  tabs,
  profile,
  profileTestId,
  previewTimeline,
  onGenerateAssetImage,
  allowAssetEditing = false,
  roleId,
  onTakeToChat,
  toolbarAction,
  unreadMomentsCount = 0,
}: {
  tab: WorldTab
  onTabChange: (tab: WorldTab) => void
  onClose: () => void
  onOpenSession: (sessionId: string) => void
  onOpenShelf?: () => void
  recentByRole: Record<string, { sessionId: string; title: string; updatedAt: number }>
  /** Playground / 测试专用只读朋友圈样张。 */
  momentsPreview?: MomentsPreviewData
  /** 正式页默认 Alice 流；Playground 可显式覆盖。 */
  momentsAppearance?: 'default' | 'social-feed' | 'alice-feed'
  /** WorldHub 已有标题时隐藏 Moments 重复标题行。 */
  hideMomentsHeader?: boolean
  /** Playground 可用自定义人物世界头图替代默认标题行。 */
  hideHeader?: boolean
  /** 控制朋友圈操作区；previewData 只决定数据来源。 */
  showSocialActions?: boolean
  compactClosedComposer?: boolean
  /** 正式页与 Playground 都复用 Foundation 图片预览；previewData 只决定数据来源。 */
  enableImagePreview?: boolean
  /** Playground / 测试专用业务样张；存在时替代对应真实面板，避免读取生产数据。 */
  previewPanels?: Partial<Record<WorldTab, ReactNode>>
  /** 候选先验收 Foundation 标签呈现，正式导航在回流许可前保持原样。 */
  previewTabVariant?: 'surface'
  /** 候选组合可隐藏不属于该页面的 Tab；默认产品世界仍保留完整入口。 */
  hiddenTabs?: readonly WorldTab[]
  /** Playground 可替换用户可见标签；内部 tab key 保持稳定，正式页面默认文案不变。 */
  tabLabels?: Partial<Record<WorldTab, string>>
  /** Playground 可提供独立的生活面 Tab 定义；不传时保持正式页面的既有入口。 */
  tabs?: readonly WorldTabDefinition[]
  profile?: WorldProfile
  profileTestId?: string
  previewTimeline?: CompanionTodayTimeline
  onGenerateAssetImage?: (asset: WorldAssetRecord) => void
  /** 人物世界正式入口只浏览；独立资产维护入口不受影响。 */
  allowAssetEditing?: boolean
  roleId?: string
  onTakeToChat?: (opts: { text: string }) => void
  /** 组合页可把当前生活面的刷新动作放到统一生活面工具栏；未传入时保持正式默认布局。 */
  toolbarAction?: ReactNode
  /** 朋友圈新回复或新动态未读计数 */
  unreadMomentsCount?: number
}) {
  const canEditAssets = allowAssetEditing
  const visibleTabs = (tabs ?? WORLD_TABS).filter((item) => !hiddenTabs.includes(item.id))
  const labelFor = (item: WorldTabDefinition) => tabLabels?.[item.id] ?? item.label
  const [worldRefreshToken, setWorldRefreshToken] = useState(0)
  const [worldRefreshing, setWorldRefreshing] = useState(false)

  useEffect(() => {
    const unsub = window.electronAPI?.companion?.onTimelineUpdated?.((payload) => {
      if (roleId && payload?.roleId && payload.roleId !== roleId) return
      setWorldRefreshToken(current => current + 1)
    })
    return () => unsub?.()
  }, [roleId])

  const refreshLabel = ({ moments: '刷新朋友圈', journal: '刷新日记', keepsakes: '刷新礼物', assets: '刷新衣柜', wardrobe: '刷新衣柜', culture: '刷新文化角', home: '刷新家居', cast: '刷新通讯录', footprints: '刷新足迹' } as const)[tab]
  const defaultToolbarAction = !toolbarAction ? (
    <IconButton
      label={refreshLabel}
      disabled={worldRefreshing}
      aria-busy={worldRefreshing}
      onClick={() => {
        setWorldRefreshing(true)
        setWorldRefreshToken(current => current + 1)
      }}
    >
      <RefreshCw size={14} className={worldRefreshing ? 'animate-spin motion-reduce:animate-none' : undefined} />
    </IconButton>
  ) : null
  return (
    <div className="world-shape-scope flex h-full flex-col" style={layoutProfileStyle('world')} data-testid="world-hub">
      {!hideHeader && (profile ? <WorldProfileHeader profile={profile} testId={profileTestId} roleId={roleId} initialTimeline={previewTimeline} onTakeToChat={onTakeToChat} onViewMoment={() => onTabChange('moments')} onClose={onClose} /> : <div
        className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-3"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="min-w-0">
          <h1 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            人物世界
          </h1>
          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {visibleTabs.map(labelFor).join('、')} — 一个口袋里的生活面。
          </p>
        </div>
        <IconButton label="返回聊天" onClick={onClose} style={{ color: 'var(--text-muted)' }}>
          <X size={14} />
        </IconButton>
      </div>)}

      <div className="flex min-w-0 shrink-0 items-center gap-2 border-b px-5 py-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
        <TabStrip
          label="人物世界分区"
          variant={previewPanels ? previewTabVariant ?? 'pill' : 'pill'}
          items={visibleTabs.map(item => ({
            id: item.id,
            label: labelFor(item),
            icon: item.icon,
            panelId: 'world-panel-' + item.id,
            testId: 'world-tab-' + item.id,
            badge: item.id === 'moments' && unreadMomentsCount > 0 ? (
              <span
                data-testid="moments-tab-badge"
                className="ml-1 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 text-[9px] font-bold text-white shadow-sm"
                style={{ background: 'var(--danger, #ef4444)' }}
                aria-label={`有 ${unreadMomentsCount} 条未读动态`}
              >
                {unreadMomentsCount > 99 ? '99+' : unreadMomentsCount}
              </span>
            ) : undefined,
          }))}
          activeId={tab}
          onSelect={id => { const target = visibleTabs.find(item => item.id === id); if (target) { setWorldRefreshing(false); onTabChange(target.id) } }}
        />
        {(toolbarAction ?? defaultToolbarAction) && <div className="shrink-0">{toolbarAction ?? defaultToolbarAction}</div>}
      </div>

      <div id={`world-panel-${tab}`} role="tabpanel" className="min-h-0 flex-1 overflow-y-auto scrollbar-hover scrollbar-stable">
        {previewPanels?.[tab] ?? (
          <>
            {tab === 'moments' && <MomentsPanel roleId={roleId} onTakeToChat={onTakeToChat} onClose={onClose} onLoadingChange={setWorldRefreshing} refreshToken={momentsPreview ? undefined : worldRefreshToken} previewData={momentsPreview} appearance={momentsAppearance ?? 'alice-feed'} hideHeader={hideMomentsHeader ?? true} showSocialActions={showSocialActions} compactClosedComposer={compactClosedComposer} enableImagePreview={enableImagePreview} previewChrome="minimal" avatarSrc={profile?.avatarSrc} />}
            {tab === 'journal' && <WorldJournalPanel roleId={roleId} onTakeToChat={onTakeToChat} refreshToken={worldRefreshToken} onLoadingChange={setWorldRefreshing} />}
            {tab === 'keepsakes' && <WorldKeepsakesPanel roleId={roleId} onTakeToChat={onTakeToChat} refreshToken={worldRefreshToken} onLoadingChange={setWorldRefreshing} />}
            {tab === 'wardrobe' && <AssetsPanel roleId={roleId} refreshToken={worldRefreshToken} onLoadingChange={setWorldRefreshing} allowAssetEditing={canEditAssets} onGenerateAssetImage={canEditAssets ? onGenerateAssetImage : undefined} showAssetTabs={false} showAddControls={false} presentation="wardrobe-gallery" />}
            {(tab === 'culture' || tab === 'home' || tab === 'footprints') && <WorldDetailsPanel roleId={roleId} onTakeToChat={onTakeToChat} refreshToken={worldRefreshToken} onLoadingChange={setWorldRefreshing} tab={tab} allowAssetEditing={canEditAssets} onGenerateAssetImage={canEditAssets ? onGenerateAssetImage : undefined} showDetailTitle={false} showAddControls={false} />}
            {tab === 'cast' && (
              <WorldContactsPanel roleId={roleId} refreshToken={worldRefreshToken} onLoadingChange={setWorldRefreshing} />
            )}
          </>
        )}
      </div>
    </div>
  )
}
