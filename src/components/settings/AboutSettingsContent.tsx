import { Download, FolderOpen, LoaderCircle, RefreshCw, Sparkles } from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import { SettingCard, SettingGroup, SettingRow, SettingsPageHeader, SettingSwitch } from './SettingsFields'
import { LAYOUT_CLASSES } from '../../shared/content-layout'

export type AboutUpdateState =
  | { phase: 'idle' }
  | { phase: 'checking' }
  | { phase: 'up-to-date' }
  | { phase: 'available'; version: string }
  | { phase: 'downloading'; version: string; percent: number }
  | { phase: 'downloaded'; version: string }
  | { phase: 'error'; message: string }

export interface AboutSettingsContentProps {
  developerMode: boolean
  onDeveloperModeChange: (enabled: boolean) => void
  onOpenDataDir?: () => void
  /** 当前应用图标（优先显示用户自定义应用图标，否则跟随当前激活伙伴头像） */
  appIconDataUrl?: string | null
  appVersion?: string
  isPackaged?: boolean
  updateState?: AboutUpdateState
  onCheckUpdate?: () => void
  onDownloadUpdate?: () => void
  onInstallUpdate?: () => void
  testIdPrefix?: string
  showHeader?: boolean
}

/**
 * 关于页内容同时服务正式设置和 Playground 样张。
 *
 * 背景：开发者模式决定侧栏 Debug / Playground 入口，但不能把入口开关做成孤儿控件，
 *       也不能让候选页直接写生产设置。
 * 设计意图：页面结构和 SettingSwitch 只维护一份；正式页注入真实 developerMode 与更新状态，
 *       候选页只改内存样张。调用方负责保存、失败恢复和入口刷新。
 * 关键约束：组件不直接读取任何 IPC；关闭开发者模式只表示入口收回，
 *       不删除诊断数据、资产或后台服务。
 */
export function AboutSettingsContent({
  developerMode,
  onDeveloperModeChange,
  onOpenDataDir,
  appIconDataUrl,
  appVersion = '0.1.0',
  isPackaged = false,
  updateState = { phase: 'idle' },
  onCheckUpdate,
  onDownloadUpdate,
  onInstallUpdate,
  testIdPrefix = '',
  showHeader = true,
}: AboutSettingsContentProps) {
  const updateDescription = updateState.phase === 'checking'
    ? '正在检查新版本…'
    : updateState.phase === 'up-to-date'
      ? `当前 v${appVersion} 已是最新版本`
      : updateState.phase === 'available'
        ? `发现新版本 v${updateState.version}，可立即下载`
        : updateState.phase === 'downloading'
          ? `正在下载更新… ${updateState.percent}%`
          : updateState.phase === 'downloaded'
            ? `新版本 v${updateState.version} 已下载完成，重启应用即可安装`
            : updateState.phase === 'error'
              ? updateState.message
              : `当前版本 v${appVersion}${isPackaged ? '' : '（开发模式）'}`

  return (
    <div className={LAYOUT_CLASSES.section} data-testid={`${testIdPrefix}section-about`}>
      {showHeader ? <SettingsPageHeader title="关于 My Agent" /> : null}
      <SettingCard>
        <div className="flex items-center gap-3.5">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}
          >
            {appIconDataUrl ? (
              <img
                src={appIconDataUrl}
                alt="My Agent 头像"
                data-testid={`${testIdPrefix}about-app-icon`}
                className="h-full w-full object-cover"
              />
            ) : (
              <Sparkles size={18} style={{ color: 'var(--companion-accent-warm)' }} aria-hidden="true" />
            )}
          </div>
          <div>
            <div className="text-[15.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>My Agent</div>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--text-muted)' }}>有性格、有记忆，也会和你一起成长。</p>
          </div>
        </div>
        <div className="mt-5 grid gap-3 border-t pt-4 text-[12px] sm:grid-cols-3" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
          <div><div style={{ color: 'var(--text-muted)' }}>版本</div><div className="mt-1 text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>{appVersion}{isPackaged ? '' : ' · 开发中'}</div></div>
          <div><div style={{ color: 'var(--text-muted)' }}>运行环境</div><div className="mt-1 text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>Electron</div></div>
          <div>
            <div style={{ color: 'var(--text-muted)' }}>数据位置</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>本机存储</span>
              {onOpenDataDir && (
                <ActionButton size="sm" onClick={onOpenDataDir} data-testid={`${testIdPrefix}about-open-data-dir`}>
                  <FolderOpen size={12} aria-hidden="true" />
                  打开目录
                </ActionButton>
              )}
            </div>
          </div>
        </div>
        {onCheckUpdate && (
          <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
            <SettingRow label="软件更新" description={updateDescription}>
              {updateState.phase === 'available' && onDownloadUpdate ? (
                <ActionButton tone="accent" onClick={onDownloadUpdate} data-testid={`${testIdPrefix}about-download-update`}>
                  <Download size={13} aria-hidden="true" />
                  下载更新
                </ActionButton>
              ) : updateState.phase === 'downloaded' && onInstallUpdate ? (
                <ActionButton tone="accent" onClick={onInstallUpdate} data-testid={`${testIdPrefix}about-install-update`}>
                  重启并安装
                </ActionButton>
              ) : (
                <ActionButton
                  onClick={onCheckUpdate}
                  disabled={updateState.phase === 'checking' || updateState.phase === 'downloading'}
                  data-testid={`${testIdPrefix}about-check-update`}
                >
                  {(updateState.phase === 'checking' || updateState.phase === 'downloading') ? (
                    <LoaderCircle size={13} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw size={13} aria-hidden="true" />
                  )}
                  {updateState.phase === 'downloading' ? `下载中 ${updateState.percent}%` : '检查更新'}
                </ActionButton>
              )}
            </SettingRow>
          </div>
        )}
      </SettingCard>
      <SettingGroup title="开发者选项">
        <SettingCard>
          <SettingSwitch
            checked={developerMode}
            label="开发者模式"
            description="开启后显示 Debug 与 Playground 入口；关闭不会删除任何数据或设置。"
            onChange={onDeveloperModeChange}
            testId={`${testIdPrefix}settings-developer-mode`}
          />
        </SettingCard>
      </SettingGroup>
    </div>
  )
}
