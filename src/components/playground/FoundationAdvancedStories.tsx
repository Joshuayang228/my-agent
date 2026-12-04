/**
 * Foundation 候选与补齐故事：把当前已使用或已批准探索的控件放进隔离样张。
 *
 * 背景：部分控件已经在产品中以原生元素或局部实现出现，但尚未形成统一生产组件；
 *       另一些控件还没有稳定产品契约，仍需要先确认交互形态。
 * 设计意图：这里提供可见、可点、可键盘理解的候选故事，不把候选样张伪装成正式依赖。
 * 关键约束：不调用 IPC、不写设置或会话；正式组件落地前，候选故事只作为 Playground 证据。
 */

import { useRef, useState, type ChangeEvent } from 'react'
import { ChevronDown, Command, FileText, MessageCircle, MoreHorizontal, MousePointerClick, Search, X } from 'lucide-react'
import { StoryBlock } from './StoryBlock'
import { PageHeader } from '../layout/PageHeader'
import { DiffViewer, DiffViewControls, type DiffViewMode } from '../foundation/DiffViewer'
import { WorkspaceSubtoolbar } from '../foundation/WorkspaceSubtoolbar'
import { WorkspaceToolMenu } from '../foundation/WorkspaceToolMenu'
import { ActionButton } from '../foundation/ActionButton'
import { Button } from '../foundation/Button'
import { DateField } from '../foundation/DateField'
import { MetricStrip } from '../foundation/MetricStrip'
import { IconButton } from '../foundation/IconButton'
import { ImagePreviewImage } from '../foundation/ImagePreviewImage'
import { InlineNotice } from '../foundation/InlineNotice'
import { ModalShell } from '../foundation/ModalShell'
import { MediaGalleryCard, MediaSceneBanner } from '../foundation/MediaGalleryCard'
import { FloatingMenuItem, PopoverSurface } from '../foundation/PopoverSurface'
import { SelectField } from '../foundation/SelectField'
import { Switch } from '../foundation/Switch'
import { TimeSelect } from '../foundation/TimeSelect'
import { Tooltip } from '../foundation/Tooltip'
import { CheckboxField } from '../foundation/CheckboxField'
import { SegmentedControl } from '../foundation/SegmentedControl'
import { TextField } from '../foundation/TextField'
import momentTeaByWindow from '../../assets/playground/moment-tea-by-window.jpg'
import { LAYOUT_CLASSES, mediaFrameStyle } from '../../shared/content-layout'
import { type AdvancedFoundationStoryKey } from '../../shared/foundation-story-registry'

function ActionButtonStory() {
  return <div className="flex flex-wrap items-center gap-2">
    <ActionButton variant="solid" tone="accent">保存</ActionButton>
    <ActionButton tone="accent">重新读取</ActionButton>
    <ActionButton>用系统应用打开</ActionButton>
    <ActionButton variant="plain">取消</ActionButton>
    <ActionButton tone="danger">删除</ActionButton>
    <ActionButton disabled>不可用</ActionButton>
  </div>
}

function SelectStory() {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <label className="space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
        <span>模型</span>
        <SelectField defaultValue="balanced" aria-label="模型">
          <option value="balanced">平衡模式</option>
          <option value="quality">高质量模式</option>
          <option value="fast">快速模式</option>
        </SelectField>
      </label>
      <label className="space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
        <span>未选择</span>
        <SelectField defaultValue="" aria-label="未选择">
          <option value="">请选择</option>
          <option value="one">选项一</option>
        </SelectField>
      </label>
      <label className="space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
        <span>禁用</span>
        <SelectField defaultValue="locked" disabled aria-label="禁用选择">
          <option value="locked">当前不可修改</option>
        </SelectField>
      </label>
    </div>
  )
}

function TimeSelectStory() {
  const [value, setValue] = useState('22')
  return <div className="grid max-w-md gap-3 sm:grid-cols-2"><label className="space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}><span>默认整点</span><TimeSelect aria-label="默认整点" value={value} onChange={(event) => setValue(event.target.value)} /></label><label className="space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}><span>禁用</span><TimeSelect aria-label="禁用整点" value="8" disabled /></label><p className="text-[10px] leading-4 sm:col-span-2" style={{ color: 'var(--text-muted)' }}>只提供 00:00–23:00；开始与结束相同表示关闭勿扰，跨午夜由业务层解释。</p></div>
}

function DateFieldStory() {
  const [date, setDate] = useState('2026-11-27')
  const [emptyDate, setEmptyDate] = useState('')
  return (
    <div className="grid max-w-lg gap-3 sm:grid-cols-3">
      <label className="space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
        <span className="block">默认日期</span>
        <DateField aria-label="默认日期" value={date} onChange={setDate} />
      </label>
      <label className="space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
        <span className="block">空值待选</span>
        <DateField aria-label="空值日期" value={emptyDate} onChange={setEmptyDate} />
      </label>
      <label className="space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
        <span className="block">禁用</span>
        <DateField aria-label="禁用日期" value="2026-11-27" onChange={() => {}} disabled />
      </label>
    </div>
  )
}

function DialogStory() {
  const [open, setOpen] = useState(false)
  return (
    <div className="space-y-3">
      <ActionButton onClick={() => setOpen(true)}>打开对话框</ActionButton>
      <ModalShell open={open} onClose={() => setOpen(false)} ariaLabel="确认清理样张" panelClassName="max-w-sm p-4">
        <div className="flex items-center gap-2">
          <h5 className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>确认清理样张</h5>
          <IconButton label="关闭对话框" size={24} className="ml-auto" onClick={() => setOpen(false)} style={{ color: 'var(--text-muted)' }}><X size={14} /></IconButton>
        </div>
        <p className="mt-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>这里不会删除真实文件或修改生产数据。</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setOpen(false)}>取消</Button>
          <Button tone="accent" onClick={() => setOpen(false)}>确认</Button>
        </div>
      </ModalShell>
    </div>
  )
}

function PopoverStory() {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative max-w-sm">
      <ActionButton className="gap-1" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        查看筛选说明 <ChevronDown size={13} />
      </ActionButton>
      <PopoverSurface open={open} onClose={() => setOpen(false)} placement="bottom-left" role="dialog" ariaLabel="筛选说明" className="w-64 p-3">
        <p className="text-[11px] font-medium" style={{ color: 'var(--text-primary)' }}>筛选说明</p>
        <p className="mt-1 text-[11px] leading-4" style={{ color: 'var(--text-muted)' }}>弹出层依附触发器出现，内容较短，不承担页面跳转。</p>
      </PopoverSurface>
    </div>
  )
}

function DropdownMenuStory() {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative max-w-xs">
      <ActionButton className="gap-1" onClick={() => setOpen((value) => !value)} aria-haspopup="menu" aria-expanded={open}>
        更多操作 <MoreHorizontal size={14} />
      </ActionButton>
      <PopoverSurface open={open} onClose={() => setOpen(false)} placement="bottom-left" role="menu" ariaLabel="更多操作菜单" className="w-44">
        <FloatingMenuItem onClick={() => setOpen(false)}>复制</FloatingMenuItem>
        <FloatingMenuItem disabled>暂不可用</FloatingMenuItem>
        <FloatingMenuItem danger onClick={() => setOpen(false)}>删除样张</FloatingMenuItem>
      </PopoverSurface>
    </div>
  )
}

function ComboboxStory() {
  const [query, setQuery] = useState('')
  const options = ['小林 · 默认伙伴', '小林 · 沉稳体贴', '开发助手 · 样张']
  const filtered = options.filter((option) => option.toLocaleLowerCase('zh-CN').includes(query.toLocaleLowerCase('zh-CN')))
  return (
    <div className="max-w-sm">
      <label className="relative block">
        <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
        <TextField appearance="outlined" className="h-9 w-full pl-8 pr-3 text-xs" value={query} onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)} placeholder="搜索伙伴" aria-label="搜索伙伴" role="combobox" aria-expanded="true" aria-controls="playground-combobox-options" />
      </label>
      <div id="playground-combobox-options" className="mt-2 rounded-[var(--radius-md)] border p-1 shadow-lg" role="listbox" aria-label="伙伴选项" style={{ borderColor: 'var(--border-color)', background: 'var(--dropdown-bg)' }}>
        {filtered.length > 0 ? filtered.map((option) => <ActionButton variant="plain" role="option" aria-selected="false" key={option} className="w-full !justify-start border-0 rounded-md px-2.5 py-1.5 text-left text-[11px]">{option}</ActionButton>) : <p className="px-2 py-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>没有匹配结果</p>}
      </div>
    </div>
  )
}

function CommandStory() {
  const [query, setQuery] = useState('')
  const commands = ['打开设置', '新建对话', '查看最近记忆', '运行质量检查']
  const filtered = commands.filter((command) => command.includes(query))
  return (
    <div className="max-w-md rounded-[var(--radius-md)] border p-1.5 shadow-lg" role="search" style={{ borderColor: 'var(--border-color)', background: 'var(--dropdown-bg)' }}>
      <div className="flex items-center gap-2 border-b px-1.5 pb-2 pt-0.5" style={{ borderColor: 'var(--border-subtle)' }}><Command size={14} style={{ color: 'var(--text-muted)' }} /><TextField appearance="embedded" className="min-w-0 flex-1 text-xs" value={query} onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)} placeholder="搜索动作…" aria-label="搜索动作" /></div>
      <div className="mt-1 space-y-0.5">{filtered.map((command, index) => <ActionButton variant="plain" key={command} className="w-full !justify-start gap-2 border-0 rounded-md px-2.5 py-1.5 text-left text-[11px]" style={{ color: index === 0 ? 'var(--accent-fg)' : 'var(--text-secondary)', background: index === 0 ? 'var(--accent-subtle)' : undefined }}>{command}<span className="ml-auto text-[10px]" style={{ color: 'var(--text-muted)' }}>Enter</span></ActionButton>)}</div>
    </div>
  )
}

function ContextMenuStory() {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  return (
    <div ref={rootRef} className="relative max-w-md" onContextMenu={(event) => { event.preventDefault(); setOpen(true) }}>
      <div className="rounded-lg border border-dashed p-5 text-center text-[11px]" style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}>在这里右键，或点击下方按钮打开上下文菜单</div>
      <ActionButton className="mt-2" onClick={() => setOpen((value) => !value)}>打开上下文菜单</ActionButton>
      <PopoverSurface
        open={open}
        onClose={() => setOpen(false)}
        containerRef={rootRef}
        placement="bottom-left"
        role="menu"
        ariaLabel="上下文菜单"
        className="w-44"
      >
        <FloatingMenuItem role="menuitem" onClick={() => setOpen(false)}>复制路径</FloatingMenuItem>
        <FloatingMenuItem role="menuitem" danger onClick={() => setOpen(false)}>删除条目</FloatingMenuItem>
      </PopoverSurface>
    </div>
  )
}

function ScrollAreaStory() {
  const variants = [
    { label: '默认悬停细条', cls: 'scrollbar-hover', desc: '静止透明，悬停显现 6px 圆角细条' },
    { label: '稳定占槽（主视口）', cls: 'scrollbar-hover scrollbar-stable', desc: '预留 6px 透明槽，内容增减不跳动' },
    { label: '常显细条（终端/日志）', cls: 'scrollbar-hover scrollbar-always', desc: '始终可见低对比细条' },
  ]
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {variants.map((item) => (
        <div key={item.label} className="rounded-[var(--radius-md)] border p-2.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
          <div className="mb-1.5 text-[11.5px] font-medium" style={{ color: 'var(--text-primary)' }}>{item.label}</div>
          <div
            className={`${item.cls} h-28 overflow-auto rounded-[var(--radius-sm)] p-2`}
            tabIndex={0}
            aria-label={item.label}
            style={{ background: 'var(--bg-secondary)' }}
          >
            {Array.from({ length: 10 }, (_, index) => (
              <p key={index} className="mb-1.5 text-[11px] leading-4" style={{ color: 'var(--text-secondary)' }}>
                第 {index + 1} 行：{item.desc}
              </p>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function TooltipStory() {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <Tooltip label="批注" shortcut="Ctrl+Shift+." side="bottom" align="start">
        <IconButton label="批注 (Ctrl+Shift+.)" title="" size={32} style={{ border: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
          <MousePointerClick size={15} />
        </IconButton>
      </Tooltip>
      <Tooltip label="对话" side="right" align="center">
        <IconButton label="对话" title="" size={32} style={{ border: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
          <MessageCircle size={15} />
        </IconButton>
      </Tooltip>
      <Tooltip label="复制路径" shortcut="Ctrl+Shift+C" side="top" align="center">
        <IconButton label="复制路径" title="" size={32} style={{ border: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
          <Command size={14} />
        </IconButton>
      </Tooltip>
    </div>
  )
}

function SkeletonStory() {
  return <div className="max-w-md space-y-2" aria-label="内容加载中"><div className="h-3 w-28 animate-pulse rounded" style={{ background: 'var(--bg-tertiary)' }} /><div className="h-3 w-full animate-pulse rounded" style={{ background: 'var(--bg-tertiary)' }} /><div className="h-3 w-4/5 animate-pulse rounded" style={{ background: 'var(--bg-tertiary)' }} /></div>
}

function ProgressStory() {
  return <div className="max-w-md space-y-3"><div><div className="mb-1 flex justify-between text-[11px]" style={{ color: 'var(--text-secondary)' }}><span>索引项目</span><span>64%</span></div><div className="h-2 overflow-hidden rounded-full" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={64} aria-label="索引项目进度" style={{ background: 'var(--bg-tertiary)' }}><div className="h-full w-[64%] rounded-full" style={{ background: 'var(--accent-emphasis)' }} /></div></div><div><div className="mb-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>等待后台阶段完成</div><div className="h-2 overflow-hidden rounded-full" role="progressbar" aria-label="后台任务进行中" style={{ background: 'var(--bg-tertiary)' }}><div className="h-full w-2/5 animate-pulse rounded-full" style={{ background: 'var(--accent)' }} /></div></div></div>
}

function DiffViewerStory() {
  const [mode, setMode] = useState<DiffViewMode>('split')
  const [scene, setScene] = useState('standard')
  const before = scene === 'empty' ? '' : "const mode = 'fast'\nreturn streamChat()"
  const after = scene === 'long' ? Array.from({ length: 100 }, (_, index) => `const item${index} = '${'long '.repeat(30)}'`).join('\n') : "const mode = 'balanced'\nreturn streamChat()"
  return <div className="min-w-0 space-y-3" data-testid="foundation-diff-code">
    <div className="flex items-center justify-between gap-2">
      <SelectField aria-label="差异样张" className="h-8 px-2 text-xs" value={scene} onChange={(event) => setScene(event.target.value)}><option value="standard">标准</option><option value="empty">空旧稿</option><option value="long">长文件</option></SelectField>
      <DiffViewControls mode={mode} canSplit onChange={setMode} />
    </div>
    <div className="max-h-80 overflow-auto overscroll-contain" data-testid="foundation-diff-scroll">
      <DiffViewer mode={mode} before={before} after={after} language="typescript" unified={before.split('\n').map((line) => `- ${line}`).concat(after.split('\n').map((line) => `+ ${line}`)).join('\n')} />
    </div>
  </div>
}

function SegmentedControlStory() {
  const [value, setValue] = useState('preview')
  return <SegmentedControl ariaLabel="样张视图" value={value} onChange={setValue}
    items={[{ id: 'preview', label: '预览' }, { id: 'source', label: '源码' }, { id: 'locked', label: '锁定', disabled: true }]} />
}

function WorkspaceToolMenuStory() {
  const [selected, setSelected] = useState('尚未添加')
  return <div className="flex items-center gap-3" data-testid="foundation-workspace-tool-menu">
    <WorkspaceToolMenu items={[{ id: 'files', label: '文件', icon: <FileText size={14} /> }, { id: 'review', label: '审阅', icon: <FileText size={14} /> }]} onSelect={(id) => setSelected(id === 'files' ? '文件' : '审阅')} />
    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>当前：{selected}</span>
  </div>
}

function CheckboxStory() {
  const [checked, setChecked] = useState(true)
  return <div className="flex flex-wrap gap-4 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
    <label className="flex items-center gap-2"><CheckboxField checked={checked} onChange={(event) => setChecked(event.target.checked)} />启用记忆</label>
    <label className="flex items-center gap-2"><CheckboxField defaultChecked={false} />允许提醒</label>
    <label className="flex items-center gap-2"><CheckboxField disabled defaultChecked />已锁定</label>
    <label className="flex items-center gap-2"><CheckboxField disabled />不可用</label>
  </div>
}

function SwitchStory() {
  const [autoSave, setAutoSave] = useState(true)
  const [tips, setTips] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-6">
      <Switch checked={autoSave} onChange={setAutoSave} label="自动保存" showLabel />
      <Switch checked={tips} onChange={setTips} label="轻量提示" size="sm" showLabel />
      <Switch checked={false} onChange={() => {}} label="禁用开关" disabled showLabel />
    </div>
  )
}

function InlineNoticeStory() {
  return (
    <div className="max-w-xl space-y-2">
      <InlineNotice tone="info">这是一条说明信息，用于表达能力边界或只读状态。</InlineNotice>
      <InlineNotice tone="success">模型连接测试通过，已同步写入当前路由配置。</InlineNotice>
      <InlineNotice tone="warning" action={<ActionButton size="sm" variant="plain">去配置</ActionButton>}>
        主对话路由尚未指定默认模型，请先在设置中启用可用连接。
      </InlineNotice>
      <InlineNotice tone="danger" action={<ActionButton size="sm" tone="accent">重试</ActionButton>}>
        保存失败：磁盘写入超时，当前本地草稿仍已为你保留。
      </InlineNotice>
    </div>
  )
}

function WorkspaceSubtoolbarStory() {
  const [mode, setMode] = useState<'preview' | 'source'>('preview')
  const [annotateActive, setAnnotateActive] = useState(false)
  const [dirty, setDirty] = useState(true)
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border" style={{ borderColor: 'var(--border-color)', background: 'color-mix(in srgb, var(--bg-primary) 55%, var(--bg-secondary))' }}>
      <WorkspaceSubtoolbar
        leading={
          <SegmentedControl
            ariaLabel="子工具栏样张视图"
            value={mode}
            onChange={(next) => setMode(next as 'preview' | 'source')}
            items={[{ id: 'preview', label: '预览' }, { id: 'source', label: '源码' }]}
          />
        }
        annotateAction={{
          active: annotateActive,
          onToggle: () => setAnnotateActive((value) => !value),
          hint: '点击开启批注模式',
        }}
        saveAction={{
          dirty,
          saving: false,
          onSave: () => setDirty(false),
        }}
        onOpenExternal={() => {}}
      />
      <div className="flex items-center justify-between border-t px-4 py-2.5 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
        <span>当前视图：{mode === 'preview' ? '预览' : '源码'} · 批注：{annotateActive ? '已开启' : '关闭'}</span>
        {!dirty && <ActionButton size="sm" variant="plain" onClick={() => setDirty(true)}>模拟修改出现保存钮</ActionButton>}
      </div>
    </div>
  )
}

function ImagePreviewImageStory() {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <ImagePreviewImage
        src={momentTeaByWindow}
        alt="窗边茶饮样张"
        className="h-32 w-48 rounded-[var(--radius-md)] border object-cover"
        style={{ borderColor: 'var(--border-subtle)' }}
      />
      <p className="max-w-xs text-[11px] leading-5" style={{ color: 'var(--text-muted)' }}>
        保持原始尺寸不变，点击图片即可直接拉起统一 `ImageViewer` 全屏预览与缩放工具栏。
      </p>
    </div>
  )
}

function FormFieldStory() {
  const [enabled, setEnabled] = useState(true)
  return <div className="grid gap-3 md:grid-cols-2"><label className="space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}><span>显示名称</span><TextField appearance="outlined" className="h-9 w-full px-2 text-xs" defaultValue="小林" aria-label="显示名称" /><small className="block text-[10px]" style={{ color: 'var(--text-muted)' }}>辅助说明与控件保持同一组。</small></label><label className="space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}><span>错误字段</span><TextField appearance="outlined" className="h-9 w-full px-2 text-xs" defaultValue="" aria-label="错误字段" aria-invalid="true" /><small className="block text-[10px]" style={{ color: 'var(--danger)' }}>请输入有效内容。</small></label><label className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}><CheckboxField defaultChecked aria-label="启用记忆" />启用记忆</label><Switch checked={enabled} onChange={setEnabled} label="自动保存" showLabel /></div>
}

function MediaGalleryCardStory() {
  return (
    <div className="space-y-4">
      <MediaSceneBanner
        media={
          <div className="w-full overflow-hidden rounded-md" style={mediaFrameStyle('scene')}>
            <img src={momentTeaByWindow} alt="场景头卡示意图" className="block h-full w-full object-cover" />
          </div>
        }
      >
        <h4 className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>场景头卡 · 左图右文</h4>
        <p className="text-[12px] leading-5" style={{ color: 'var(--text-secondary)' }}>桌面端左图固定 300px（16/9），把首屏空间留给下方物件陈列网格。</p>
      </MediaSceneBanner>
      <div className={LAYOUT_CLASSES.cardGrid}>
        {['横向陈列卡 · 礼物', '横向陈列卡 · 足迹'].map((title) => (
          <MediaGalleryCard
            key={title}
            as="button"
            media={
              <div className="w-full overflow-hidden" style={mediaFrameStyle('card')}>
                <img src={momentTeaByWindow} alt={title} className="block h-full w-full object-cover" />
              </div>
            }
          >
            <span className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</span>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>4/3 图框 · 宽度锁定 190–220px</span>
          </MediaGalleryCard>
        ))}
      </div>
    </div>
  )
}

function MetricStripStory() {
  return (
    <div className="space-y-4">
      <MetricStrip
        aria-label="独立卡片三列指标"
        items={[
          { label: '输入 Token', value: '37,248' },
          { label: '输出 Token', value: '694', subValue: '129 tok/s' },
          { label: '耗时', value: '6.8s', subValue: '首字 1.4s' },
        ]}
      />
      <div className="overflow-hidden rounded-[var(--radius-card)] border" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
        <div className="px-5 py-3 text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>嵌卡无框态（flush · 避免框中框）</div>
        <MetricStrip
          variant="flush"
          aria-label="嵌卡四列含缓存与语义色"
          className="border-b-0"
          items={[
            { label: '输入 Token', value: '17,852' },
            { label: '输出 Token', value: '217', subValue: '131 tok/s' },
            { label: '缓存命中', value: '12,400', subValue: '69%', tone: 'success' },
            { label: '耗时', value: '3.4s', subValue: '首字 1.2s', tone: 'accent' },
          ]}
        />
      </div>
    </div>
  )
}

function assertNever(value: never): never {
  throw new Error(`未注册的 Foundation advanced story renderer: ${String(value)}`)
}

function storyContent(story: AdvancedFoundationStoryKey) {
  switch (story) {
    case 'foundation.page-header': return <StoryBlock title="页面标题" source="src/components/layout/PageHeader.tsx" edge adopted><PageHeader title="诊断记录" description="标题与辅助说明" /><div className="max-w-64" data-testid="page-header-narrow"><PageHeader title="窄宽记录" description="很长的辅助说明保持单行省略，不挤压标题和操作" metaInline meta={<ActionButton>刷新</ActionButton>} /></div></StoryBlock>
    case 'foundation.action-button': return <StoryBlock title="文字动作按钮" source="src/components/foundation/ActionButton.tsx" edge adopted><ActionButtonStory /></StoryBlock>
    case 'foundation.select': return <StoryBlock title="下拉选择" source="src/components/foundation/SelectField.tsx" adopted><SelectStory /></StoryBlock>
    case 'foundation.time-select': return <StoryBlock title="整点时间" source="src/components/foundation/TimeSelect.tsx" adopted><TimeSelectStory /></StoryBlock>
    case 'foundation.date-field': return <StoryBlock title="日期选择" source="src/components/foundation/DateField.tsx" adopted><DateFieldStory /></StoryBlock>
    case 'foundation.dialog': return <StoryBlock title="对话框" source="src/components/foundation/ModalShell.tsx" edge adopted><DialogStory /></StoryBlock>
    case 'foundation.media-gallery-card': return <StoryBlock title="媒体画廊卡片" source="src/components/foundation/MediaGalleryCard.tsx" edge adopted><MediaGalleryCardStory /></StoryBlock>
    case 'foundation.metric-strip': return <StoryBlock title="指标条" source="src/components/foundation/MetricStrip.tsx" edge adopted><MetricStripStory /></StoryBlock>
    case 'foundation.image-preview-image': return <StoryBlock title="可放大图片" source="src/components/foundation/ImagePreviewImage.tsx" edge adopted><ImagePreviewImageStory /></StoryBlock>
    case 'foundation.popover': return <StoryBlock title="弹出层" source="src/components/foundation/PopoverSurface.tsx" edge adopted><PopoverStory /></StoryBlock>
    case 'foundation.dropdown-menu': return <StoryBlock title="下拉菜单" source="src/components/foundation/PopoverSurface.tsx · Dropdown Menu" edge><DropdownMenuStory /></StoryBlock>
    case 'foundation.workspace-tool-menu': return <StoryBlock title="工作区工具菜单" source="src/components/foundation/WorkspaceToolMenu.tsx" edge adopted><WorkspaceToolMenuStory /></StoryBlock>
    case 'foundation.segmented-control': return <StoryBlock title="分段选择" source="src/components/foundation/SegmentedControl.tsx" edge adopted><SegmentedControlStory /></StoryBlock>
    case 'foundation.combobox': return <StoryBlock title="可搜索选择" source="src/components/playground/FoundationAdvancedStories.tsx · Combobox candidate" edge><ComboboxStory /></StoryBlock>
    case 'foundation.command': return <StoryBlock title="命令面板" source="src/components/playground/FoundationAdvancedStories.tsx · Command candidate" edge><CommandStory /></StoryBlock>
    case 'foundation.context-menu': return <StoryBlock title="右键菜单" source="src/components/playground/FoundationAdvancedStories.tsx · Context Menu candidate" edge><ContextMenuStory /></StoryBlock>
    case 'foundation.scroll-area': return <StoryBlock title="滚动区域" source="src/components/playground/FoundationAdvancedStories.tsx · Scroll Area candidate" edge><ScrollAreaStory /></StoryBlock>
    case 'foundation.tooltip': return <StoryBlock title="提示浮层" source="src/components/foundation/Tooltip.tsx" edge adopted><TooltipStory /></StoryBlock>
    case 'foundation.inline-notice': return <StoryBlock title="行内提示条" source="src/components/foundation/InlineNotice.tsx" edge adopted><InlineNoticeStory /></StoryBlock>
    case 'foundation.skeleton': return <StoryBlock title="骨架屏" source="src/components/playground/FoundationAdvancedStories.tsx · Skeleton candidate" edge><SkeletonStory /></StoryBlock>
    case 'foundation.progress': return <StoryBlock title="进度条" source="src/components/playground/FoundationAdvancedStories.tsx · Progress candidate" edge><ProgressStory /></StoryBlock>
    case 'foundation.diff-viewer': return <StoryBlock title="差异查看器" source="src/components/foundation/DiffViewer.tsx" edge adopted><DiffViewerStory /></StoryBlock>
    case 'foundation.workspace-subtoolbar': return <StoryBlock title="工作区子工具栏" source="src/components/foundation/WorkspaceSubtoolbar.tsx" edge adopted><WorkspaceSubtoolbarStory /></StoryBlock>
    case 'foundation.form-field': return <StoryBlock title="表单字段" source="src/components/playground/FoundationAdvancedStories.tsx · Form Field" edge><FormFieldStory /></StoryBlock>
    case 'foundation.checkbox': return <StoryBlock title="复选框" source="src/components/foundation/CheckboxField.tsx" edge adopted><CheckboxStory /></StoryBlock>
    case 'foundation.switch': return <StoryBlock title="开关" source="src/components/foundation/Switch.tsx" edge adopted><SwitchStory /></StoryBlock>
    default: return assertNever(story)
  }
}

export function FoundationAdvancedStories({ story }: { story: AdvancedFoundationStoryKey }) {
  return <div className="space-y-3" data-testid={`foundation-story-${story.replace('foundation.', '')}`}>{storyContent(story)}</div>
}
