import { buildImageDraftPrompt } from '../../shared/request-draft-prompts'
/**
 * 页面级基线故事：把正式壳层组件放进固定视口，先确认组合态的比例与层级。
 * 该展厅只提供静态 props，不创建会话、不发送模型请求，也不保存设置。
 */

import { useMemo, useRef, useState, type Dispatch, type MouseEvent, type ReactNode, type SetStateAction } from 'react'
import { ArrowRight, Check, ChevronDown, ChevronRight, Folder, MapPin, PanelLeftOpen, PanelRight, RotateCcw, Search, Sparkles, X } from 'lucide-react'
import { SettingsExperienceCandidate } from './SettingsExperienceCandidate'
import { PlaygroundStateSwitcher } from './PlaygroundLayout'
import { PlaygroundCandidateControls, PlaygroundCandidateControlsTarget, WorldCandidateControls, WorldCandidateControlsTarget, WorldCandidateRefresh } from './WorldCandidateControls'
import { LAYOUT_CLASSES, layoutProfileStyle } from '../../shared/content-layout'
import { CultureExperienceCandidate } from './CultureExperienceCandidate'
import { JournalExperienceCandidate } from './JournalExperienceCandidate'
import { KeepsakesExperienceCandidate } from './KeepsakesExperienceCandidate'
import { HomeExperienceCandidate } from './HomeExperienceCandidate'
import { FootprintsExperienceCandidate } from './FootprintsExperienceCandidate'
import { WardrobeIconOptions, wardrobePreviewIcons, type WardrobeIconStyle } from './WardrobeIconOptions'
import { MomentsExperienceCandidate } from './MomentsExperienceCandidate'
import { WorkspaceDock, WorkspaceExperienceCandidate } from './WorkspaceExperienceCandidate'
import { MemoryPanel, type MemoryPreviewEvidence } from '../MemoryPanel'
import { PermissionConfirmCard } from '../chat/PermissionConfirmCard'
import { ChatWelcome } from '../chat/ChatWelcome'
import { CharacterShelfContent } from '../companion/CharacterShelfContent'
import { ChatComposer } from '../chat/ChatComposer'
import { ChatModelSwitcherMenu } from '../chat/ChatModelSwitcherMenu'
import { ChatAttachmentTray, ChatFileChip, type ChatFileAttachmentView } from '../chat/ChatAttachments'
import { ChatApprovalControl, type ChatApprovalMode } from '../chat/ChatApprovalControl'
import type { ChatModelMenuGroups, ChatModelOption } from '../../shared/model-routing'
import { ChatMessageFrame } from '../chat/ChatMessageFrame'
import { MarkdownRenderer } from '../MarkdownRenderer'
import { ImagePreviewImage } from '../foundation/ImagePreviewImage'
import { ReasoningCallback } from '../chat/callbacks/ReasoningCallback'
import { ToolCallbackList } from '../chat/callbacks/ToolCallbackList'
import { ContentCallbackCue } from '../chat/callbacks/ContentCallback'
import type { ToolCallbackItem } from '../chat/callbacks/types'
import { formatCompanionErrorBubble } from '../../shared/companion-error-voice'
import { ActionButton } from '../foundation/ActionButton'
import { IconButton } from '../foundation/IconButton'
import { InlineNotice } from '../foundation/InlineNotice'
import { MomentsPanel, type MomentItem, type MomentMediaItem, type MomentsPreviewData } from '../MomentsPanel'
import { NavigationRail, DEFAULT_RAIL_WORLD_SHORTCUTS, type RailShortcutId } from '../shell/NavigationRail'
import { PrimarySidebar, type SidebarSession } from '../shell/PrimarySidebar'
import { WorldHub, type WorldTab } from '../shell/WorldHub'
import { AssetsPanel } from '../AssetsPanel'
import { ContactsExperienceCandidate } from './ContactsExperienceCandidate'
import type { WorldAssetRecord } from '../world/WorldAssetEditor'
import type { MemoryEntry } from '../../shared/types'
import { MEMORY_GROUPS } from '../../shared/memory-groups'
import type { PlaygroundTabId } from './catalog'
import { PLAYGROUND_PERSONAS, type PlaygroundPersona } from '../../shared/playground-journey-fixtures'
import momentTeaByWindow from '../../assets/playground/moment-tea-by-window.jpg'
import linAvatar from '../../assets/playground/contact-lin-avatar.png'
import yaoAvatar from '../../assets/playground/contact-yao-avatar.png'
import homeOverviewBanner from '../../assets/playground/home-overview.png'
import travelCanalBanner from '../../assets/playground/travel-canal.png'
import { CompanionSceneBackdrop } from '../CompanionSceneBackdrop'

const PERSONA_VISUALS: Record<string, { avatarSrc: string; bannerSrc: string; themeColor: string }> = {
  lin: {
    avatarSrc: linAvatar,
    bannerSrc: travelCanalBanner,
    themeColor: '#D97706',
  },
  yao: {
    avatarSrc: yaoAvatar,
    bannerSrc: travelCanalBanner,
    themeColor: '#0D9488',
  },
}
import wardrobeJacket from '../../assets/playground/wardrobe-gray-blue-jacket.png'
import wardrobeCasualOutfit from '../../assets/playground/wardrobe-lin-casual-outfit.png'
import wardrobeCommuteOutfit from '../../assets/playground/wardrobe-lin-commute-outfit.png'
import wardrobeSportOutfit from '../../assets/playground/wardrobe-lin-sport-outfit.png'
import wardrobeTop from '../../assets/playground/wardrobe-top.png'
import wardrobeBottom from '../../assets/playground/wardrobe-bottom.png'
import wardrobeShoes from '../../assets/playground/wardrobe-shoes.png'
import wardrobeShirt from '../../assets/playground/wardrobe-shirt.png'
import wardrobeTrousers from '../../assets/playground/wardrobe-trousers.png'
import wardrobeCommuteShoes from '../../assets/playground/wardrobe-commute-shoes.png'
import wardrobeSportTop from '../../assets/playground/wardrobe-sport-top.png'
import wardrobeSportBottom from '../../assets/playground/wardrobe-sport-bottom.png'

type SurfaceId = 'chat' | 'sidebar' | 'dock' | 'world' | 'memory' | 'settings'

const SURFACES: { id: SurfaceId; label: string; description: string; adopted: boolean }[] = [
  { id: 'chat', label: 'Chat 壳', description: 'Sidebar 底部开发入口候选、会话标题、居中欢迎区与紧凑输入卡', adopted: false },
  { id: 'sidebar', label: 'Primary Sidebar', description: '伙伴身份、会话与底栏入口', adopted: true },
  { id: 'dock', label: 'Right Dock', description: '文件、审阅、终端与 Debug 层级', adopted: true },
  { id: 'world', label: '人物世界', description: '生活面 tab 与内容节奏', adopted: true },
  { id: 'memory', label: '记忆', description: '四类长期记忆、独立条目卡、敏感项与编辑态', adopted: true },
  { id: 'settings', label: '设置', description: '设置分组与详情区的整体密度', adopted: true },
]

const NOW = Date.now()
type MemoryPreviewGroup = 'identity' | 'collaboration' | 'communication' | 'relationship'

interface MemoryPreviewGroupDefinition {
  id: MemoryPreviewGroup
  label: string
  memories: MemoryEntry[]
}

/**
 * 这里的展示分组是 Playground 的用户心智候选，不改变生产 MemoryCategory。
 * 每条 fixture 只归一个主类，避免“关于你”成为无边界的兜底分类。
 */
const MEMORY_PREVIEW_GROUPS: MemoryPreviewGroupDefinition[] = [
  {
    id: 'identity',
    label: '身份信息',
    memories: [
      { id: 'memory-user-identity', category: 'identity', content: '正在做一款人格化桌面 Agent。', createdAt: NOW - 12 * 86_400_000, updatedAt: NOW - 12 * 86_400_000 },
      { id: 'memory-user-background', category: 'identity', content: '既懂产品，也愿意亲自理解工程实现。', createdAt: NOW - 10 * 86_400_000, updatedAt: NOW - 10 * 86_400_000 },
      { id: 'memory-user-focus', category: 'preference', content: '长期关注人格化体验，以及产品设计与工程落地之间的关系。', createdAt: NOW - 3 * 86_400_000, updatedAt: NOW - 3 * 86_400_000 },
    ],
  },
  {
    id: 'collaboration',
    label: '工作方式',
    memories: [
      { id: 'memory-user-workflow', category: 'workflow', content: '先研究现有实现，再形成判断和施工方案。', createdAt: NOW - 9 * 86_400_000, updatedAt: NOW - 8 * 86_400_000 },
      { id: 'memory-user-validation', category: 'workflow', content: '复杂改动要先写施工合同，并按步骤验收。', createdAt: NOW - 7 * 86_400_000, updatedAt: NOW - 6 * 86_400_000 },
      { id: 'memory-relationship-root-cause', category: 'feedback', content: '发现问题时先定位根因，不用猜测式修改。', createdAt: NOW - 2 * 86_400_000, updatedAt: NOW - 2 * 86_400_000 },
      { id: 'memory-user-quality', category: 'preference', content: '交付不能只做到能运行，也要达到应有的审美与完成度。', createdAt: NOW - 3 * 86_400_000, updatedAt: NOW - 3 * 86_400_000 },
    ],
  },
  {
    id: 'communication',
    label: '沟通偏好',
    memories: [
      { id: 'memory-user-voice', category: 'voice', content: '偏好直接、清楚、有判断依据的回答。', createdAt: NOW - 5 * 86_400_000, updatedAt: NOW - 5 * 86_400_000 },
      { id: 'memory-relationship-purpose', category: 'feedback', content: '希望新增卡片和入口前，先说明它解决什么问题。', createdAt: NOW - 6 * 86_400_000, updatedAt: NOW - 6 * 86_400_000 },
      { id: 'memory-relationship-density', category: 'preference', content: '不喜欢无意义的层级、重复说明和打扰式提示。', createdAt: NOW - 4 * 86_400_000, updatedAt: NOW - 4 * 86_400_000 },
    ],
  },
  {
    id: 'relationship',
    label: '我们之间',
    memories: [
      { id: 'memory-relationship-research', category: 'feedback', content: '我们约定：先参考 Alice 和项目现状，再形成自己的判断。', createdAt: NOW - 11 * 86_400_000, updatedAt: NOW - 11 * 86_400_000 },
      { id: 'memory-relationship-playground', category: 'workflow', content: '我们约定：候选先在 Playground 验收，再决定是否回流正式产品。', createdAt: NOW - 8 * 86_400_000, updatedAt: NOW - 7 * 86_400_000 },
      { id: 'memory-relationship-boundary', category: 'fact', content: '我们共同确定：人物世界呈现伙伴生活，记忆管理长期信息。', createdAt: NOW - 86_400_000, updatedAt: NOW - 86_400_000 },
    ],
  },
]

const SENSITIVE_MEMORY_FIXTURE: MemoryEntry = {
  id: 'memory-sensitive',
  category: 'fact',
  content: '最近在调整睡眠和处方药安排。',
  createdAt: NOW,
  updatedAt: NOW,
}

const MEMORY_PREVIEW_EVIDENCE: Partial<Record<string, MemoryPreviewEvidence>> = {
  'memory-user-identity': { source: '你介绍正在做的人格化桌面 Agent 时留下的背景（隔离样张）' },
  'memory-user-background': { source: '你长期展现出的产品与工程工作方式（隔离样张）' },
  'memory-user-focus': { source: '你长期关注产品与工程如何共同落地（隔离样张）' },
  'memory-user-quality': { source: '你对交付质量提出的持续要求（隔离样张）' },
  'memory-user-workflow': { source: '你多次确认的研究与协作方式（隔离样张）' },
  'memory-user-validation': { source: '你对复杂改动的长期要求（隔离样张）' },
  'memory-relationship-root-cause': { source: '你对问题处理方式的明确要求（隔离样张）' },
  'memory-user-voice': { source: '你对回复方式给出的反馈（隔离样张）' },
  'memory-relationship-purpose': { source: '你对页面结构提出的持续要求（隔离样张）' },
  'memory-relationship-density': { source: '你对信息密度和层级的反馈（隔离样张）' },
  'memory-relationship-research': { source: '我们共同确认的研究顺序（隔离样张）' },
  'memory-relationship-playground': { source: '我们共同确认的产品施工流程（隔离样张）' },
  'memory-relationship-boundary': { source: '我们共同确定的产品边界（隔离样张）' },
  'memory-sensitive': { source: '你主动提到的近况（隔离样张）' },
}

const MOMENTS_PREVIEW_FIXTURES: MomentsPreviewData = {
  roleId: 'lin',
  roleName: '小林',
  summary: '今天的生活节奏比较松，他把下午留给了整理桌面和散步。',
  items: [
    {
      id: 'playground-moment-1', roleId: 'lin', eventId: 'fixture-walk',
      publishedAt: NOW - 35 * 60_000, text: '把窗帘拉开了一点，泡了杯乌龙茶，准备先把桌面清出一块。',
      meta: { type: 'daily', location: '家中', interactions: [{ kind: 'comment', castName: '小航', text: '这次先别把自己排得太满。' }] },
      media: [{ src: momentTeaByWindow, alt: '窗边的乌龙茶、笔记和远处山影' }],
    },
    {
      id: 'playground-moment-2', roleId: 'lin', eventId: 'fixture-notes',
      publishedAt: NOW - 3 * 3_600_000, text: '路过河边的时候记下了一个想法：慢一点，反而能看见今天真正想做的事。',
      meta: { type: 'mood', location: '河边', interactions: [{ kind: 'coframe', castName: '阿禾' }] },
    },
    {
      id: 'playground-moment-3', roleId: 'lin', eventId: 'fixture-tea',
      publishedAt: NOW - 26 * 3_600_000, text: '下午茶时间。今天没有急着把所有事情做完，留一点空白也很好。',
      meta: { type: 'daily', location: '窗边', interactions: [] },
    },
  ] satisfies MomentItem[],
}

/**
 * Playground 只用同一张确定性图片验证朋友圈画廊的几何，不把样张当作生产生活事实。
 * 背景：生图结果会在真实运行时异步到达，图片数量变化最容易造成动态卡片跳动；这里必须先验证 2 / 3 / 9 张的固定占位。
 * 设计意图：沿用 Alice 的“动态内画廊”结构，单图保持横向内容比例，多图统一方格，而不是另造相册组件。
 * 关键约束：每个媒体项都必须有稳定的 `src`、替代文本和方格占位；不要用加载完成后才决定高度的布局。
 */
function momentGallery(count: number, label: string): MomentMediaItem[] {
  return Array.from({ length: count }, (_, index) => ({
    src: momentTeaByWindow,
    alt: `${label}第${index + 1}张`,
  }))
}

const MOMENTS_GALLERY_FIXTURES: MomentItem[] = [
  {
    id: 'playground-moment-gallery-2', roleId: 'lin', eventId: 'fixture-gallery-2',
    publishedAt: NOW - 8 * 3_600_000, text: '今天只选了两张照片，留一点空白给正在发生的事情。',
    meta: { type: 'daily', location: '窗边', interactions: [] },
    media: momentGallery(2, '两图样张'),
  },
  {
    id: 'playground-moment-gallery-3', roleId: 'lin', eventId: 'fixture-gallery-3',
    publishedAt: NOW - 12 * 3_600_000, text: '三张照片记录下午的光线、桌面和那杯还没喝完的茶。',
    meta: { type: 'daily', location: '家中', interactions: [] },
    media: momentGallery(3, '三图样张'),
  },
  {
    id: 'playground-moment-gallery-9', roleId: 'lin', eventId: 'fixture-gallery-9',
    publishedAt: NOW - 18 * 3_600_000, text: '九宫格适合一段完整的生活片段，但每张图仍然属于同一条动态。',
    meta: { type: 'mood', location: '河边', interactions: [] },
    media: momentGallery(9, '九宫格样张'),
  },
]


/**
 * 将同一组确定性动态投影到当前实验主角，保持故事结构稳定而让跨页面身份变化可见。
 * 背景：产品体验需要验证“当前主角”贯穿 Chat、人物世界六个生活面，而不是每个页面各自写死名字。
 * 关键约束：只复制 Playground fixture，不读取生产生活事件，也不改变正式 Moments 数据。
 */
function momentsPreviewForPersona(persona: PlaygroundPersona): MomentsPreviewData {
  return {
    ...MOMENTS_PREVIEW_FIXTURES,
    roleId: persona.id,
    roleName: persona.name,
    summary: `${persona.name}今天的生活节奏比较松，留了一点时间整理桌面和散步。`,
    items: [...MOMENTS_PREVIEW_FIXTURES.items, ...MOMENTS_GALLERY_FIXTURES].map((item) => ({
      ...item,
      roleId: persona.id,
    })),
  }
}

const SAMPLE_SESSIONS: SidebarSession[] = [
  {
    id: 'surface-session-1',
    title: '把右坞整理一下',
    createdAt: Date.now() - 86_400_000,
    updatedAt: Date.now() - 20 * 60_000,
    messageCount: 8,
    roleId: 'lin',
    sessionKind: 'main',
  },
  {
    id: 'surface-session-2',
    title: '今天想聊点轻松的',
    createdAt: Date.now() - 2 * 86_400_000,
    updatedAt: Date.now() - 2 * 3_600_000,
    messageCount: 5,
    roleId: 'lin',
    sessionKind: 'main',
  },
]

function noop() {}

function SurfaceViewport({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="playground-experience-stage flex min-h-[580px] flex-1 flex-col overflow-hidden rounded-2xl border p-2 sm:p-3" data-testid={testId} style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}>
      <div className="playground-experience-canvas flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl" style={{ background: 'var(--bg-primary)' }}>
        {children}
      </div>
    </div>
  )
}

const PAGE_CANDIDATE_STYLE = `
    .playground-sidebar-candidate {
      align-self: stretch;
      display: flex;
      align-items: stretch;
    }
    .playground-sidebar-candidate > [data-testid="primary-sidebar"] {
      flex: 0 0 auto;
    }
    .playground-chat-sidebar-motion {
      overflow: hidden;
      transition: width var(--motion-normal) var(--motion-ease), opacity var(--motion-normal) var(--motion-ease);
    }
    @media (prefers-reduced-motion: reduce) {
      .playground-chat-sidebar-motion { transition: none; }
    }
    .playground-sidebar-candidate [data-testid="primary-sidebar"] button[title="记忆"] { display: none; }
    .playground-sidebar-candidate [data-testid="primary-sidebar"] .grid:has(> button[title="记忆"]) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .playground-memory-candidate [data-testid="memory-category-filters"] {
      display: none;
    }
  `

type ChatJourney = 'welcome' | 'conversation' | 'stream' | 'attachments' | 'work' | 'confirmation' | 'completed' | 'failed'

const CHAT_JOURNEYS: Array<{ id: ChatJourney; label: string; description: string }> = [
  { id: 'welcome', label: '初次进入', description: '轻量欢迎，不打断主任务。' },
  { id: 'conversation', label: '正在聊天', description: '对话成为页面的唯一主叙事。' },
  { id: 'stream', label: '思考与工具', description: '完整展示思考中/完成、工具七态、旁白、生图与人格化报错。' },
  { id: 'attachments', label: '图片与文件', description: '展示已发送的图片/文件消息样式与输入区待发送图片缩略图、文件附件胶囊。' },
  { id: 'work', label: '处理中', description: '需要工作区时，再让它按需出现。' },
  { id: 'confirmation', label: '需确认', description: '高影响操作必须在对话中说明并等待用户决定。' },
  { id: 'completed', label: '已完成', description: '任务结果回到对话，而不是留在工作区。' },
  { id: 'failed', label: '未完成', description: '说明失败原因并保留重试和回到对话的路径。' },
]

const ATTACHMENT_PENDING_IMAGES = [
  { id: 'pending-img-1', src: momentTeaByWindow, fileName: 'window-tea.jpg' },
  { id: 'pending-img-2', src: homeOverviewBanner, fileName: 'room-overview.png' },
]

const ATTACHMENT_PENDING_FILES: ChatFileAttachmentView[] = [
  { id: 'pending-file-1', name: 'content-layout.ts', sizeBytes: 4280 },
  { id: 'pending-file-2', name: '产品视觉评审.pdf', sizeBytes: 1_840_000 },
]

const STREAM_TOOL_FIXTURES: ToolCallbackItem[] = [
  {
    callId: 'preview-tool-pending',
    name: 'file_search',
    args: {},
    streamingArgs: '{"pattern": "World*", "path": "src/components/"}',
    status: 'pending',
    collapsed: true,
  },
  {
    callId: 'preview-tool-running',
    name: 'companion_read_world',
    args: { view: 'moments', limit: 5 },
    status: 'running',
    collapsed: true,
  },
  {
    callId: 'preview-tool-done',
    name: 'file_read',
    args: { path: 'src/shared/content-layout.ts', startLine: 1, endLine: 24 },
    result: 'export const SPACING = { tight: 8, compact: 12, normal: 16, relaxed: 20, wide: 24 } as const',
    status: 'done',
    collapsed: true,
  },
  {
    callId: 'preview-tool-moment',
    name: 'companion_post_moment',
    args: { text: '下午窗边风很舒服，泡了一壶乌龙茶慢慢理桌面。' },
    result: '已发布朋友圈动态（id: preview-moment-1）',
    status: 'done',
    collapsed: true,
  },
  {
    callId: 'preview-tool-asset',
    name: 'companion_create_asset',
    args: { kind: 'culture', name: '海边手记' },
    result: '已写入文化角书架（id: preview-asset-1）',
    status: 'done',
    collapsed: true,
  },
  {
    callId: 'preview-tool-image',
    name: 'image_generate',
    args: { prompt: '午后窗边乌龙茶与笔记本，柔和自然光', aspectRatio: '4:3' },
    result: '已生成配图 1 张',
    status: 'done',
    collapsed: true,
    generatedImages: [
      {
        id: 'preview-gen-img-1',
        path: 'preview/moment-tea-by-window.jpg',
        mimeType: 'image/jpeg',
        width: 1200,
        height: 900,
        byteLength: 81790,
      },
    ],
  },
  {
    callId: 'preview-tool-error',
    name: 'shell_exec',
    args: { command: 'git push --force' },
    result: '工具错误：高风险命令已被权限策略拦截，未执行任何改动。',
    status: 'error',
    collapsed: true,
  },
]

const STREAM_WORK_TOOLS: ToolCallbackItem[] = [
  {
    callId: 'work-tool-running',
    name: 'file_read',
    args: { path: 'src/components/chat/callbacks/ToolCallbackList.tsx' },
    status: 'running',
    collapsed: true,
  },
  {
    callId: 'work-tool-pending',
    name: 'file_search',
    args: {},
    streamingArgs: '{"pattern": "ReasoningCallback"}',
    status: 'pending',
    collapsed: false,
  },
]

const STREAM_COMPLETED_TOOLS: ToolCallbackItem[] = [
  {
    callId: 'completed-tool-done',
    name: 'file_read',
    args: { path: 'docs/progress.md', startLine: 1, endLine: 20 },
    result: '已读取今日任务清单与优先项。',
    status: 'done',
    collapsed: true,
  },
]

const PLAYGROUND_CHAT_MODEL_GROUPS: ChatModelMenuGroups = {
  primaryModels: [
    { connectionId: 'pg-openai', connectionName: 'OpenAI 主账号', model: 'gpt-4o' },
    { connectionId: 'pg-anthropic', connectionName: '研究助手', model: 'claude-sonnet-4' },
  ],
  otherModels: [
    { connectionId: 'pg-openrouter', connectionName: '国际流动', model: 'deepseek-chat' },
    { connectionId: 'pg-openrouter', connectionName: '国际流动', model: 'deepseek-reasoner' },
  ],
  activePrimary: { connectionId: 'pg-openai', connectionName: 'OpenAI 主账号', model: 'gpt-4o' },
}

const readPreviewGeneratedImage = async () => ({
  ok: true as const,
  dataUrl: momentTeaByWindow,
  fileName: 'window-tea-preview.jpg',
})

/**
 * Playground 只模拟 Chat 任务生命周期的可见状态，不驱动真实 Prompt、工具或权限引擎。
 * 背景：先确认用户何时需要确认、何时看到结果或失败，避免把不稳定模型输出当作 UI 验收前提。
 * 关键约束：只有 work 状态显示五功能工作区；确认由舞台级全局层承载，完成回到普通回复，失败保留恢复动作。处理中不再把任务进度卡塞进消息流。
 */
function ChatTaskJourney({ journey, onJourneyChange }: { journey: ChatJourney; onJourneyChange: (journey: ChatJourney) => void }) {
  if (journey === 'failed') {
    return (
      <InlineNotice
        tone="danger"
        testId="chat-surface-failed"
        action={(
          <div className="flex flex-wrap items-center gap-1.5">
            <ActionButton size="sm" tone="accent" onClick={() => onJourneyChange('work')} data-testid="chat-surface-retry-task">
              <RotateCcw size={11} className="mr-1 inline" />重试
            </ActionButton>
            <ActionButton size="sm" variant="plain" onClick={() => onJourneyChange('conversation')} data-testid="chat-surface-return-to-conversation">
              回到对话
            </ActionButton>
          </div>
        )}
      >
        这次还没有完成：我没能读取目标材料，因此没有修改任何内容。你可以重试，或者先继续聊聊再决定。
      </InlineNotice>
    )
  }

  // 需确认由舞台级确认层承载，已完成由普通伙伴回复承载；两者都不再向消息流追加业务卡片。
  return null
}

function ChatSurface({ persona, onNavigate, onOpenRoleShelf }: { persona: PlaygroundPersona; onNavigate?: (tab: PlaygroundTabId) => void; onOpenRoleShelf?: () => void }) {
  const visuals = PERSONA_VISUALS[persona.id]
  const sessionFilterRef = useRef<HTMLInputElement>(null)
  const [viewport, setViewport] = useState<'standard' | 'split'>('standard')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarReopenReady, setSidebarReopenReady] = useState(true)
  const sidebarReopenRef = useRef<HTMLButtonElement>(null)
  const sidebarCandidateRef = useRef<HTMLDivElement>(null)
  const [journey, setJourneyState] = useState<ChatJourney>('welcome')
  const [previewInput, setPreviewInput] = useState('')
  const [previewFiles, setPreviewFiles] = useState<string[]>([])
  const [previewMessage, setPreviewMessage] = useState('')
  const previewFileRef = useRef<HTMLInputElement>(null)
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const [selectedModel, setSelectedModel] = useState<ChatModelOption>(PLAYGROUND_CHAT_MODEL_GROUPS.primaryModels[0])
  const [modelMenuOpen, setModelMenuOpen] = useState(false)
  const [approvalMode, setApprovalMode] = useState<ChatApprovalMode>('confirm-all')
  const [railShortcuts, setRailShortcuts] = useState<RailShortcutId[]>(() => [...DEFAULT_RAIL_WORLD_SHORTCUTS])
  const [streamProcessExpanded, setStreamProcessExpanded] = useState(false)
  const [reasoningExpanded, setReasoningExpanded] = useState(false)
  const [activeReasoningExpanded, setActiveReasoningExpanded] = useState(true)
  const [streamTools, setStreamTools] = useState<ToolCallbackItem[]>(() => STREAM_TOOL_FIXTURES.map((item) => ({ ...item })))
  const [workTools, setWorkTools] = useState<ToolCallbackItem[]>(() => STREAM_WORK_TOOLS.map((item) => ({ ...item })))
  const [completedTools, setCompletedTools] = useState<ToolCallbackItem[]>(() => STREAM_COMPLETED_TOOLS.map((item) => ({ ...item })))
  const [pendingPreviewImages, setPendingPreviewImages] = useState(() => ATTACHMENT_PENDING_IMAGES.map((item) => ({ ...item })))
  const [pendingAttachmentFiles, setPendingAttachmentFiles] = useState<ChatFileAttachmentView[]>(() => ATTACHMENT_PENDING_FILES.map((item) => ({ ...item })))
  const toggleToolIn = (setter: Dispatch<SetStateAction<ToolCallbackItem[]>>) => (callId: string) => {
    setter((items) => items.map((item) => (item.callId === callId ? { ...item, collapsed: item.collapsed === false } : item)))
  }
  const finishSidebarCollapse = () => {
    setSidebarReopenReady(true)
    requestAnimationFrame(() => sidebarReopenRef.current?.focus())
  }
  const collapseSidebar = () => {
    setSidebarReopenReady(false)
    setSidebarOpen(false)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) requestAnimationFrame(finishSidebarCollapse)
    else window.setTimeout(finishSidebarCollapse, 220)
  }
  const setJourney = (next: ChatJourney) => {
    setJourneyState(next)
  }
  const handleContextMenu = (event: MouseEvent, sessionId: string) => {
    event.preventDefault()
    void sessionId
  }
  const sendPreview = () => {
    if (!previewInput.trim()) return
    setPreviewMessage(previewInput.trim() + (previewFiles.length ? '\n附件：' + previewFiles.join('、') : ''))
    setPreviewInput('')
    setPreviewFiles([])
    setJourney('conversation')
  }
  const isWelcome = journey === 'welcome'
  const isWork = journey === 'work'
  const isTaskJourney = journey === 'work' || journey === 'confirmation' || journey === 'completed' || journey === 'failed'

  const chatComposerBlock = (
    <div className="mx-auto w-full" style={{ maxWidth: 'var(--layout-width)' }}>
      <input
        ref={previewFileRef}
        type="file"
        multiple
        hidden
        data-testid="chat-preview-file-input"
        onChange={(event) => {
          setPreviewFiles(Array.from(event.target.files ?? []).map((file) => file.name))
          event.target.value = ''
        }}
      />
      {journey === 'attachments' && (pendingAttachmentFiles.length === 0 || pendingPreviewImages.length === 0) && (
        <div className="mb-1.5 flex justify-end">
          <ActionButton
            variant="plain"
            size="sm"
            onClick={() => {
              setPendingAttachmentFiles(ATTACHMENT_PENDING_FILES.map((item) => ({ ...item })))
              setPendingPreviewImages(ATTACHMENT_PENDING_IMAGES.map((item) => ({ ...item })))
            }}
          >
            <RotateCcw size={11} className="mr-1 inline" />恢复示例图片与文件
          </ActionButton>
        </div>
      )}
      <ChatComposer
        inputProps={{
          value: previewInput,
          onChange: (event) => setPreviewInput(event.target.value),
          placeholder: isWelcome ? `和${persona.name}说说…` : `继续和${persona.name}聊聊…`,
          'data-testid': 'chat-surface-input',
          onKeyDown: (event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              sendPreview()
            }
          },
        }}
        projectControl={(
          <span className="inline-flex min-w-0 max-w-60 select-none items-center gap-1.5 px-1 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            <Folder size={13} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            <span className="truncate font-medium">my-agent</span>
            <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>· 样张项目</span>
          </span>
        )}
        modelControl={(
          <div className="relative">
            <ActionButton
              variant="plain"
              size="sm"
              data-testid="chat-current-model"
              title={selectedModel.model}
              aria-haspopup="menu"
              aria-expanded={modelMenuOpen}
              onClick={(e) => {
                e.stopPropagation()
                setModelMenuOpen((open) => !open)
              }}
              className="h-7 w-auto gap-1 rounded-md !border-0 !px-2 !text-[12px] text-[var(--text-secondary)] hover:bg-[var(--hover-overlay)] hover:!text-[var(--text-primary)]"
            >
              <span className="max-w-40 truncate">{selectedModel.model}</span>
              <ChevronDown size={11} style={{ color: 'var(--text-muted)' }} />
            </ActionButton>
            <ChatModelSwitcherMenu
              open={modelMenuOpen}
              currentModel={selectedModel.model}
              primaryModels={PLAYGROUND_CHAT_MODEL_GROUPS.primaryModels}
              otherModels={PLAYGROUND_CHAT_MODEL_GROUPS.otherModels}
              activePrimary={selectedModel}
              onSelectModel={(item) => {
                setSelectedModel(item)
                setModelMenuOpen(false)
              }}
              onOpenSettings={() => {
                setModelMenuOpen(false)
                onNavigate?.('settings')
              }}
              onClose={() => setModelMenuOpen(false)}
            />
          </div>
        )}
        modelLabel={selectedModel.model}
        sendDisabled={!previewInput.trim()}
        onSend={sendPreview}
        onAttach={() => previewFileRef.current?.click()}
        onImageGenerate={() => setPreviewInput((current) => current.trim() || buildImageDraftPrompt())}
        prefix={journey === 'attachments' ? (
          <ChatAttachmentTray
            testId="chat-preview-pending-attachments"
            images={pendingPreviewImages}
            files={[
              ...pendingAttachmentFiles,
              ...previewFiles.map((name, idx) => ({ id: `picked-${name}-${idx}`, name })),
            ]}
            onRemoveImage={(idx) => setPendingPreviewImages((list) => list.filter((_, i) => i !== idx))}
            onRemoveFile={(idx) => {
              if (idx < pendingAttachmentFiles.length) {
                setPendingAttachmentFiles((list) => list.filter((_, i) => i !== idx))
              } else {
                const pickedIdx = idx - pendingAttachmentFiles.length
                setPreviewFiles((files) => files.filter((_, i) => i !== pickedIdx))
              }
            }}
          />
        ) : previewFiles.length > 0 ? (
          <ChatAttachmentTray
            testId="chat-preview-attachments"
            images={[]}
            files={previewFiles.map((name, idx) => ({ id: `picked-${name}-${idx}`, name }))}
            onRemoveFile={(idx) => setPreviewFiles((files) => files.filter((_, i) => i !== idx))}
          />
        ) : undefined}
        approvalControl={
          <ChatApprovalControl
            value={approvalMode}
            onChange={async (next) => {
              setApprovalMode(next)
            }}
          />
        }
        inputFocusRing="card"
      />
    </div>
  )

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2" data-testid="chat-surface-toolbar" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span className="shrink-0 text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>主旅程</span>
          <div data-playground-switcher role="tablist" aria-label="Chat 主旅程">
            {CHAT_JOURNEYS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={journey === item.id}
                onClick={() => setJourney(item.id)}
                className="shrink-0 rounded px-2 py-1 text-[10px] transition"
                title={item.description}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div data-playground-switcher role="group" aria-label="Chat 样张宽度">
          {([
            { id: 'standard' as const, label: '标准宽度' },
            { id: 'split' as const, label: '分栏窄宽' },
          ]).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setViewport(item.id)
                setSidebarReopenReady(true)
                setSidebarOpen(true)
              }}
              aria-pressed={viewport === item.id}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mx-auto w-full transition-[max-width]" style={{ maxWidth: viewport === 'split' ? 760 : 1040 }}>
        <SurfaceViewport testId="chat-surface-viewport">
          <style>{PAGE_CANDIDATE_STYLE}</style>
          <div className="relative flex h-full min-h-[580px] overflow-hidden" style={{ background: 'var(--bg-primary)' }}>
            <CompanionSceneBackdrop roleId={persona.id} bannerSrc={visuals?.bannerSrc} />
            <NavigationRail
              personaName={persona.name}
              avatarSrc={visuals?.avatarSrc}
              activeView="chat"
              activeWorldTab="moments"
              worldShortcuts={railShortcuts}
              onChangeWorldShortcuts={setRailShortcuts}
              onOpenShelf={onOpenRoleShelf ?? noop}
              onNavigate={(view) => {
                if (view === 'settings') onNavigate?.('settings')
                else if (view === 'world') onNavigate?.('world')
              }}
              onOpenWorldTab={() => onNavigate?.('world')}
              developerMode
              unreadMomentsCount={1}
              activeBgTaskCount={isWork ? 1 : 0}
              frosted
              showRightBorder={!sidebarOpen}
            />
            {/* 侧栏卸载会让收起硬切且丢失内部状态；候选保留固定宽内容，只过渡外框，关闭时 inert 禁止隐藏控件获焦。 */}
              <div ref={sidebarCandidateRef} className="playground-sidebar-candidate playground-chat-sidebar-motion relative z-[1] shrink-0" data-testid="surface-sidebar-candidate"
                style={{ width: sidebarOpen ? 248 : 0, opacity: sidebarOpen ? 1 : 0 }} inert={!sidebarOpen} aria-hidden={!sidebarOpen} data-open={sidebarOpen}>
                <PrimarySidebar
                  personaName={persona.name}
                  personaBlurb={persona.blurb}
                  avatarSrc={visuals?.avatarSrc}
                  activeView="chat"
                  activeSessionId={isWelcome ? null : 'surface-session-1'}
                  sessionGroups={[{ label: '今天', items: SAMPLE_SESSIONS }]}
                  sessionPreviews={{ 'surface-session-1': '先把必须今天完成的挑出来…' }}
                  pinnedIds={[]}
                  bgStreamingSessionId={isWork ? 'surface-session-1' : null}
                  activeBgTaskCount={isWork ? 1 : 0}
                  sidebarSearchOpen={false}
                  sessionFilter=""
                  sessionFilterRef={sessionFilterRef}
                  renamingId={null}
                  renameValue=""
                  onOpenShelf={onOpenRoleShelf ?? noop}
                  onCreateSession={noop}
                  onToggleSearch={noop}
                  onSessionFilterChange={noop}
                  onCloseSearch={noop}
                  onSelectSession={noop}
                  onStartRename={noop}
                  onRenameChange={noop}
                  onCommitRename={noop}
                  onCancelRename={noop}
                  onDeleteSession={noop}
                  onContextMenu={handleContextMenu}
                  onNavigate={noop}
                  onCollapse={collapseSidebar}
                  collapseControlPlacement="header"
                  showFooter={false}
                  showBrandAvatar={false}
                  frosted
                  width={248}
                />
              </div>

            <div className="relative z-[1] flex min-w-0 flex-1 flex-col overflow-hidden" data-testid="chat-surface-main" data-persona-id={persona.id}>
                <IconButton
                  ref={sidebarReopenRef}
                  size={32}
                  label="展开侧栏"
                  onClick={() => { setSidebarReopenReady(false); setSidebarOpen(true); requestAnimationFrame(() => sidebarCandidateRef.current?.querySelector<HTMLButtonElement>('button[aria-label="收起侧栏"]')?.focus()) }}
                  className="absolute left-3 top-2 z-10 hover:bg-[var(--hover-overlay)]"
                  hidden={sidebarOpen || !sidebarReopenReady}
                  style={{ color: 'var(--accent-fg)', background: 'var(--accent-subtle)' }}
                  data-testid="surface-sidebar-reopen"
                  title="重新展开主侧栏"
                >
                  <PanelLeftOpen size={16} />
                </IconButton>
              <div className="pointer-events-none absolute inset-x-0 top-0 z-10 hidden justify-end px-3 pt-2 md:flex" data-testid="chat-surface-workspace-toolbar">
                <IconButton label={workspaceOpen ? '收起工作区' : '打开工作区'} size={32} aria-expanded={workspaceOpen} aria-controls="chat-surface-workspace-panel" onClick={() => setWorkspaceOpen((open) => !open)} className="pointer-events-auto" style={{ color: 'var(--text-secondary)' }} data-testid="chat-surface-workspace-toggle"><PanelRight size={16} aria-hidden="true" /></IconButton>
              </div>
              <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
                <div className={`flex min-h-0 flex-1 overflow-y-auto ${LAYOUT_CLASSES.gutter} ${LAYOUT_CLASSES.block}`} data-testid="chat-surface-scroll">
                  {isWelcome ? (
                    <ChatWelcome
                      title="上午好啊"
                      subtitle="今天想一起做点什么？"
                      roleName={persona.name}
                      composer={(
                        <div className={`w-full ${LAYOUT_CLASSES.gutter}`} data-testid="chat-surface-composer-area">
                          {chatComposerBlock}
                        </div>
                      )}
                      latestMoment={{
                        id: 'preview-moment-1',
                        text: '刚在甲板吹了会儿海风，顺手把今天最想聊的小事记下来了。',
                        publishedAt: Date.now() - 2 * 60 * 60 * 1000,
                        onOpen: () => onNavigate?.('world'),
                        onTalkAbout: () => setJourney('conversation'),
                      }}
                      onGreet={() => setJourney('conversation')}
                      onPlanDay={() => setJourney('conversation')}
                      onAskRecent={() => setJourney('conversation')}
                      onOpenWorld={() => onNavigate?.('world')}
                      actionTestId="chat-journey-quick-action"
                    />
                  ) : journey === 'stream' ? (
                    <div className={`mx-auto w-full ${LAYOUT_CLASSES.section} py-4`} style={{ maxWidth: 'var(--layout-width)' }} data-testid="chat-surface-message-flow">
                      <ChatMessageFrame role="user" showUserAvatar={false}>
                        <span className="whitespace-pre-wrap break-words">帮我查一下布局规范、发一条下午茶朋友圈、记一本书并画张窗边配图，顺便看看命令拦截长什么样。</span>
                      </ChatMessageFrame>

                      {/* 1. 多轮任务完成后默认收起全部过程，只留一行极轻摘要 + 最后一轮最终输出 */}
                      <ChatMessageFrame role="assistant" name={persona.name} avatarSrc={visuals?.avatarSrc} previewTimeLabel="刚刚">
                        <div className="mb-2">
                          <ActionButton
                            variant="plain"
                            onClick={() => setStreamProcessExpanded((open) => !open)}
                            aria-expanded={streamProcessExpanded}
                            className="-mx-1.5 !min-h-0 !justify-start gap-1 rounded-[var(--radius-sm)] border-0 !px-1.5 !py-1 text-left text-[12px] hover:bg-[var(--hover-overlay)]"
                          >
                            <span style={{ color: 'var(--text-secondary)' }}>
                              已思考并完成 {streamTools.length} 步处理（{streamTools.filter((t) => t.status === 'error').length} 项失败）
                            </span>
                            <ChevronRight
                              size={12}
                              className={`shrink-0 transition-transform ${streamProcessExpanded ? 'rotate-90' : ''}`}
                              style={{ color: 'var(--text-muted)' }}
                            />
                          </ActionButton>
                          {streamProcessExpanded && (
                            <div className="mt-1 mb-3.5 space-y-0.5">
                              <ReasoningCallback
                                chunks={[{ content: '1. 先检索布局文件 src/shared/content-layout.ts 确认当前间距阶梯与阅读宽度约束，避免回流后出现边缘对齐偏移；\n2. 读取伙伴生活世界状态，确认下午茶时段与当前地点一致，再发布一条自然口吻的窗边下午茶动态；\n3. 将《海边手记》收录进文化角书架，并按 4:3 画幅生成一张柔和自然光的窗边乌龙茶与笔记本配图；\n4. 遇到高风险强制推送命令时，直接按权限策略拦截并返回清晰说明，绝不静默放行；\n5. 最后把关键结论收拢在终答正文里，中间过程默认折叠，生成的图片直接留在终答下方供随时预览。' }]}
                                expanded={reasoningExpanded}
                                onToggle={() => setReasoningExpanded((expanded) => !expanded)}
                                streaming={false}
                                presentation="stable"
                                embedded
                              />
                              <ToolCallbackList
                                tools={streamTools.map((item) => ({ ...item, generatedImages: undefined }))}
                                onToggleCollapse={toggleToolIn(setStreamTools)}
                                onNavigateToWorld={() => onNavigate?.('world')}
                                embedded
                              />
                            </div>
                          )}
                        </div>
                        <MarkdownRenderer
                          content={[
                            '都帮你过了一遍，关键点先列在下面：',
                            '',
                            '~>先把窗边光线和刚刚查到的结果对齐一下，免得又漏掉空态边距',
                            '',
                            '- 共享间距来自 `src/shared/content-layout.ts` 的 `SPACING`；',
                            '- 朋友圈动态、文化角书架和配图都已处理完毕，需要核对细节时点上方过程摘要展开即可。',
                            '',
                            '```ts',
                            'export const CONTENT_LAYOUT = { gutter: 16, readingWidth: 672, sectionGap: 20 } as const',
                            '```',
                          ].join('\n')}
                        />
                        {/* 生成的图片始终留在折叠过程之外，直接呈现在终答下方 */}
                        <div className="mt-2.5">
                          <ToolCallbackList
                            tools={streamTools.filter((item) => Boolean(item.generatedImages?.length))}
                            onToggleCollapse={toggleToolIn(setStreamTools)}
                            readGeneratedImage={readPreviewGeneratedImage}
                            imagesOnly
                          />
                        </div>
                      </ChatMessageFrame>

                      {/* 2. 进行中：思考中（streaming=true）+ 回复生成中（ContentCallbackCue），同样挂在助手列内 */}
                      <ChatMessageFrame role="user" showUserAvatar={false}>
                        <span className="whitespace-pre-wrap break-words">再帮我看下思考中和回复生成中是什么状态？</span>
                      </ChatMessageFrame>
                      <ChatMessageFrame role="assistant" name={persona.name} avatarSrc={visuals?.avatarSrc} previewTimeLabel="刚刚">
                        <ReasoningCallback
                          chunks={[{ content: '正在对照正式对话流检查思考框与头像列的对齐关系、工具卡折叠态以及流式脉冲提示…' }]}
                          expanded={activeReasoningExpanded}
                          onToggle={() => setActiveReasoningExpanded((expanded) => !expanded)}
                          streaming
                          presentation="stable"
                          className="mb-2"
                        />
                        <ContentCallbackCue phase="active" />
                      </ChatMessageFrame>

                      {/* 3. 人格化错误承接气泡 */}
                      <ChatMessageFrame role="assistant" name={persona.name} avatarSrc={visuals?.avatarSrc} previewTimeLabel="刚刚">
                        <MarkdownRenderer
                          content={formatCompanionErrorBubble({
                            code: 'RATE_LIMITED',
                            message: '429 Too Many Requests: upstream rate limit exceeded',
                            roleId: persona.id,
                          }).displayMarkdown}
                        />
                      </ChatMessageFrame>
                    </div>
                  ) : journey === 'attachments' ? (
                    <div className={`mx-auto w-full ${LAYOUT_CLASSES.section} py-4`} style={{ maxWidth: 'var(--layout-width)' }} data-testid="chat-surface-message-flow">
                      {/* 1. 发出去的文件消息气泡 */}
                      <ChatMessageFrame role="user" showUserAvatar={false}>
                        <div className="mb-2 flex flex-wrap gap-2" data-testid="chat-preview-sent-files">
                          <ChatFileChip file={{ name: 'content-layout.ts', sizeBytes: 4280 }} surface="bubble" />
                          <ChatFileChip file={{ name: '产品视觉评审.pdf', sizeBytes: 1_840_000 }} surface="bubble" />
                        </div>
                        <div className="whitespace-pre-wrap break-words">帮我对照这两份文件，梳理一下页面边距和空态对齐的规则。</div>
                      </ChatMessageFrame>

                      <ChatMessageFrame role="assistant" name={persona.name} avatarSrc={visuals?.avatarSrc} previewTimeLabel="刚刚">
                        <p className="text-[14px] leading-7" style={{ color: 'var(--text-primary)' }}>
                          已经读完这两份文件了：列表与详情统一走 `contentGutterStyle()`，空态直接贴内容区全宽展示，不再额外包居中框。
                        </p>
                        <ToolCallbackList
                          tools={completedTools}
                          onToggleCollapse={toggleToolIn(setCompletedTools)}
                          className="mt-2.5"
                        />
                      </ChatMessageFrame>

                      {/* 2. 发出去的单图消息气泡 */}
                      <ChatMessageFrame role="user" showUserAvatar={false}>
                        <div className="mb-2 flex flex-wrap gap-2" data-testid="chat-preview-sent-single-image">
                          <ImagePreviewImage
                            src={momentTeaByWindow}
                            alt="window-tea.jpg"
                            className="max-h-48 max-w-full rounded-[var(--radius-md)] border"
                            buttonClassName="max-w-full"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          />
                        </div>
                        <div className="whitespace-pre-wrap break-words">帮我看看这张窗边照片的光线和构图怎么样？</div>
                      </ChatMessageFrame>

                      {/* 3. 发出去的多图 + 文件混合消息气泡 */}
                      <ChatMessageFrame role="user" showUserAvatar={false}>
                        <div className="mb-2 flex flex-wrap gap-2" data-testid="chat-preview-sent-multi-image">
                          <ImagePreviewImage
                            src={homeOverviewBanner}
                            alt="room-overview.png"
                            className="max-h-36 max-w-full rounded-[var(--radius-md)] border"
                            buttonClassName="max-w-full"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          />
                          <ImagePreviewImage
                            src={travelCanalBanner}
                            alt="canal-view.png"
                            className="max-h-36 max-w-full rounded-[var(--radius-md)] border"
                            buttonClassName="max-w-full"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          />
                        </div>
                        <div className="mb-2 flex flex-wrap gap-2">
                          <ChatFileChip file={{ name: 'frontend-guidelines.md', sizeBytes: 18_400 }} surface="bubble" />
                        </div>
                        <div className="whitespace-pre-wrap break-words">结合规范文档，帮我核对这两张页面截图的留白和层级。</div>
                      </ChatMessageFrame>

                      <ChatMessageFrame role="assistant" name={persona.name} avatarSrc={visuals?.avatarSrc} previewTimeLabel="刚刚">
                        <p className="text-[14px] leading-7" style={{ color: 'var(--text-primary)' }}>
                          两张图和规范文档都收到了。下方输入卡片内部也展示了图片缩略图与文件卡片并排的待发送托盘，悬停可移除。
                        </p>
                      </ChatMessageFrame>
                    </div>
                  ) : (
                    <div className={`mx-auto w-full ${LAYOUT_CLASSES.section} py-4`} style={{ maxWidth: 'var(--layout-width)' }} data-testid="chat-surface-message-flow">
                      <ChatMessageFrame role="user" showUserAvatar={false}>
                        <span className="whitespace-pre-wrap break-words">{previewMessage || '帮我把今天的事情理一下，先做最重要的。'}</span>
                      </ChatMessageFrame>
                      <ChatMessageFrame role="assistant" name={persona.name} avatarSrc={visuals?.avatarSrc} previewTimeLabel="刚刚">
                        <ReasoningCallback
                          chunks={[{ content: isWork ? '正在读取今天的待办记录并检查需要优先处理的三件事…' : '先确认今天必须完成的事情，再按重要程度整理，保留可以稍后再做的内容。' }]}
                          expanded={reasoningExpanded}
                          onToggle={() => setReasoningExpanded((expanded) => !expanded)}
                          streaming={isWork}
                          presentation="stable"
                          className="mb-2.5"
                        />
                        <p className="text-[14px] leading-7" data-testid={journey === 'completed' ? 'chat-surface-completed-reply' : undefined} style={{ color: 'var(--text-primary)' }}>{journey === 'completed' ? '已经整理好优先顺序。今天先处理最重要的三件事，剩下的我先放在会话里，之后可以继续接着排。' : isWork ? '正在翻看你的工作记录，稍等几秒我把优先级排出来。' : '可以。我们先把今天必须完成的事情挑出来，再给剩下的留一点喘息的空间。'}</p>
                        {isWork && (
                          <ToolCallbackList
                            tools={workTools}
                            onToggleCollapse={toggleToolIn(setWorkTools)}
                            className="mt-2.5"
                          />
                        )}
                        {journey === 'completed' && (
                          <ToolCallbackList
                            tools={completedTools}
                            onToggleCollapse={toggleToolIn(setCompletedTools)}
                            className="mt-2.5"
                          />
                        )}
                        {isWork && <ContentCallbackCue phase="active" />}
                      </ChatMessageFrame>
                      {isTaskJourney && <ChatTaskJourney journey={journey} onJourneyChange={setJourney} />}
                    </div>
                  )}
                </div>
                {!isWelcome && (
                  <div className={`shrink-0 ${LAYOUT_CLASSES.gutter} pb-5 pt-2`} data-testid="chat-surface-composer-area">
                    {chatComposerBlock}
                  </div>
                )}
              </div>
            </div>
            {journey === 'confirmation' && (
              <div className="absolute inset-0 z-[var(--z-modal)] flex items-center justify-center p-4" data-testid="chat-surface-confirmation-overlay" role="dialog" aria-modal="true" aria-label="全局操作确认" style={{ background: 'color-mix(in srgb, var(--bg-primary) 78%, transparent)', backdropFilter: 'blur(5px)' }}>
                <div className="flex w-full max-w-md flex-col items-stretch gap-3" data-testid="chat-surface-confirmation">
                  <p className="px-1 text-[11px] leading-5" style={{ color: 'var(--text-secondary)' }}>这是应用内全局确认层，不属于 Chat 消息流；确认后任务才会继续。</p>
                  <PermissionConfirmCard toolName="file_write" args={{ path: 'src/components/', operation: '整理目录结构' }} onAllow={() => setJourney('work')} onDeny={() => setJourney('failed')} />
                  <ActionButton variant="plain" onClick={() => setJourney('conversation')} data-testid="chat-surface-return-to-conversation">暂时不处理，回到对话</ActionButton>
                </div>
              </div>
            )}
              <div id="chat-surface-workspace-panel" className={`hidden min-w-0 self-stretch shrink-0 overflow-hidden border-l ${workspaceOpen ? 'md:flex' : ''}`} data-testid="chat-surface-workspace" style={{ width: viewport === 'split' ? 320 : 420, maxWidth: '45%', borderColor: 'var(--border-color)' }}>
                <WorkspaceDock initialView="files" initialScene="Markdown" onClose={() => setWorkspaceOpen(false)} />
              </div>
          </div>
        </SurfaceViewport>
      </div>
    </div>
  )
}

function SidebarSurface() {
  const sessionFilterRef = useRef<HTMLInputElement>(null)
  const handleContextMenu = (event: MouseEvent, sessionId: string) => {
    event.preventDefault()
    void sessionId
  }

  return (
    <SurfaceViewport>
      <style>{PAGE_CANDIDATE_STYLE}</style>
      <div className="flex h-full min-h-[620px]">
        <div className="playground-sidebar-candidate shrink-0" data-testid="sidebar-surface-candidate">
          <PrimarySidebar
            personaName="小林"
            personaBlurb="沉稳体贴的数字伙伴"
            avatarSrc={PERSONA_VISUALS.lin.avatarSrc}
            activeView="chat"
            activeSessionId="surface-session-1"
            sessionGroups={[{ label: '今天', items: SAMPLE_SESSIONS }]}
            sessionPreviews={{ 'surface-session-1': '先把必须今天完成的挑出来…' }}
            pinnedIds={[]}
            bgStreamingSessionId={null}
            activeBgTaskCount={0}
            sidebarSearchOpen={false}
            sessionFilter=""
            sessionFilterRef={sessionFilterRef}
            renamingId={null}
            renameValue=""
            onOpenShelf={noop}
            onCreateSession={noop}
            onToggleSearch={noop}
            onSessionFilterChange={noop}
            onCloseSearch={noop}
            onSelectSession={noop}
            onStartRename={noop}
            onRenameChange={noop}
            onCommitRename={noop}
            onCancelRename={noop}
            onDeleteSession={noop}
            onContextMenu={handleContextMenu}
            onNavigate={noop}
            onCollapse={noop}
            collapseFooterDivider
          />
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-center text-xs" style={{ color: 'var(--text-muted)' }}>
          主内容区
        </div>
      </div>
    </SurfaceViewport>
  )
}

function DockSurface() {
  return <WorkspaceExperienceCandidate />
}
function worldPreviewAsset(personaId: string, id: string, kind: string, name: string, payload: Record<string, unknown>, acquiredAt = 1): WorldAssetRecord {
  return { id: `${personaId}-${id}`, roleId: personaId, kind, name, payload, acquiredAt, sourceEventId: null }
}

function worldPreviewFixtures(persona: PlaygroundPersona) {
  const wardrobe = [
    worldPreviewAsset(persona.id, 'coat', 'wardrobe', '灰蓝薄外套', { category: 'outerwear', previewWearing: true, playgroundImageSrc: wardrobeJacket }),
    worldPreviewAsset(persona.id, 'top', 'wardrobe', '米白针织衫', { category: 'top', previewWearing: true, playgroundImageSrc: wardrobeTop }, 2),
    worldPreviewAsset(persona.id, 'bottom', 'wardrobe', '深色直筒裤', { category: 'bottom', previewWearing: true, playgroundImageSrc: wardrobeBottom }, 3),
    worldPreviewAsset(persona.id, 'shoes', 'wardrobe', '白色运动鞋', { category: 'shoes', previewWearing: true, playgroundImageSrc: wardrobeShoes }, 4),
    worldPreviewAsset(persona.id, 'shirt', 'wardrobe', '浅灰棉质宽松长袖衬衫', { category: 'top', previewImageState: 'pending', playgroundImageSrc: wardrobeShirt }, 5),
    worldPreviewAsset(persona.id, 'trousers', 'wardrobe', '深蓝细纹舒适垂坠宽腿长裤', { category: 'bottom', previewImageState: 'failed', playgroundImageSrc: wardrobeTrousers }, 6),
    worldPreviewAsset(persona.id, 'commute-shoes', 'wardrobe', '黑色低帮皮鞋', { category: 'shoes', playgroundImageSrc: wardrobeCommuteShoes }, 7),
    worldPreviewAsset(persona.id, 'sport-top', 'wardrobe', '白色运动短袖', { category: 'top', playgroundImageSrc: wardrobeSportTop }, 8),
    worldPreviewAsset(persona.id, 'sport-bottom', 'wardrobe', '深灰运动长裤', { category: 'bottom', playgroundImageSrc: wardrobeSportBottom }, 9),
  ]
  const living: WorldAssetRecord[] = [
    worldPreviewAsset(persona.id, 'reading', 'culture', '《瓦尔登湖》', { type: 'reading', detail: '正在读', note: '有时候不是事情太多，而是没有给自己留下足够的空白。', playgroundImageSrc: momentTeaByWindow }),
    worldPreviewAsset(persona.id, 'music', 'culture', '旅行的意义', { type: 'music', detail: '最近常听 · 傍晚散步' }, 2),
    worldPreviewAsset(persona.id, 'film', 'culture', '《海街日记》', { type: 'film', detail: '喜欢的电影' }, 3),
    worldPreviewAsset(persona.id, 'photo', 'culture', '窗边的光', { type: 'photography', detail: '自己的作品 · 2026 年 8 月', playgroundImageSrc: momentTeaByWindow }, 4),
    worldPreviewAsset(persona.id, 'desk', 'home', '书桌', { interior: '窗帘拉开了一点，桌面留出了一块安静的空白。', playgroundImageSrc: momentTeaByWindow }, 5),
    worldPreviewAsset(persona.id, 'lamp', 'furniture', '台灯', { description: '暖光 · 已打开' }, 6),
    worldPreviewAsset(persona.id, 'tea', 'object', '乌龙茶', { description: '刚泡好 · 还温着' }, 7),
    worldPreviewAsset(persona.id, 'home-camera', 'object', '旧相机', { description: '放在桌角' }, 8),
    worldPreviewAsset(persona.id, 'home-bag', 'object', '灰绿帆布包', { description: '挂在门边' }, 8),
    worldPreviewAsset(persona.id, 'home-umbrella', 'object', '折叠伞', { description: '放在玄关' }, 8),
    worldPreviewAsset(persona.id, 'cafe', 'footprint', '楼下咖啡店', { visitStatus: 'favorite', city: '住处附近', description: '下楼就能坐一会儿，通常带着笔记本。', playgroundImageSrc: momentTeaByWindow }, 9),
    worldPreviewAsset(persona.id, 'riverside', 'footprint', '河边步道', { visitStatus: 'favorite', city: '杭州', description: '天气好的时候会沿着水边慢慢走。' }, 10),
    worldPreviewAsset(persona.id, 'beihai', 'footprint', '北海', { visitStatus: 'wanted', city: '广西', description: '想在不赶行程的几天里去看看海。' }, 11),
  ]
  return {
    wardrobe,
    living,
    moments: [{ publishedAt: Date.UTC(2026, 8, 1), meta: { location: '杭州 · 西湖边' }, text: '和阿遥一起散步，记下了一段慢下来的下午。' }],
    presence: '下午 · 家中',
  }
}

function WardrobeCandidate({ assets, personaId }: { assets: WorldAssetRecord[]; personaId: string }) {
  const [scenario, setScenario] = useState('default')
  const [iconStyle, setIconStyle] = useState<WardrobeIconStyle>('mixed')
  const outfitIds: Record<string, string[]> = {
    commute: ['shirt', 'trousers', 'commute-shoes'],
    sport: ['sport-top', 'sport-bottom', 'shoes'],
  }
  const samples = useMemo(() => scenario === 'empty' ? [] : assets.map((asset) => ({
    ...asset,
    payload: { ...asset.payload,
      ...(scenario === 'partial' ? { previewWearing: asset.payload.category === 'outerwear' } : {}),
      ...(scenario === 'commute' || scenario === 'sport' ? { previewWearing: outfitIds[scenario].some((id) => asset.id === `${personaId}-${id}`) } : {}),
      ...(scenario === 'failure' ? { previewChangeFailure: true } : {}),
      ...(scenario === 'no-images' ? { playgroundImageSrc: undefined } : {}),
    },
  })), [assets, scenario])
  const previewOutfits = scenario === 'empty' ? [] : [
    { id: 'casual', name: '日常休闲', slots: { top: `${personaId}-top`, bottom: `${personaId}-bottom`, outerwear: `${personaId}-coat`, shoes: `${personaId}-shoes` }, imageSrc: wardrobeCasualOutfit },
    { id: 'commute', name: '外出通勤', slots: { top: `${personaId}-shirt`, bottom: `${personaId}-trousers`, shoes: `${personaId}-commute-shoes` }, imageSrc: wardrobeCommuteOutfit },
    { id: 'sport', name: '轻松运动', slots: { top: `${personaId}-sport-top`, bottom: `${personaId}-sport-bottom`, shoes: `${personaId}-shoes` }, imageSrc: wardrobeSportOutfit },
  ].map((outfit) => ({ ...outfit, slots: Object.fromEntries(Object.entries(outfit.slots).filter(([, id]) => id !== undefined)), imageSrc: personaId === 'lin' && scenario !== 'no-images' ? outfit.imageSrc : undefined, changeFailure: scenario === 'failure' }))
  return <div data-testid="world-wardrobe-fixture" data-persona-id={personaId}>
    <WorldCandidateControls>
      <PlaygroundStateSwitcher ariaLabel="衣柜状态样张" value={scenario} onChange={setScenario}
        items={[{ id: 'default', label: '完整穿搭' }, { id: 'commute', label: '外出通勤' }, { id: 'sport', label: '轻松运动' }, { id: 'partial', label: '部分穿搭' }, { id: 'pending', label: '穿搭图生成中' }, { id: 'image-failed', label: '穿搭图失败' }, { id: 'no-images', label: '无图衣柜' }, { id: 'empty', label: '空衣柜' }, { id: 'failure', label: '换上失败' }]} />
      <div className="pt-2"><WardrobeIconOptions value={iconStyle} onChange={setIconStyle} /></div>
    </WorldCandidateControls>
    <AssetsPanel key={`${personaId}-${scenario}`} previewAssets={samples} previewWearingId={samples.find((asset) => asset.payload.previewWearing === true)?.id} showAssetTabs={false} presentation="wardrobe-gallery"
      previewOutfits={previewOutfits}
      previewTabIcons={wardrobePreviewIcons(iconStyle)}
      previewOutfitImage={{ src: personaId === 'lin' ? scenario === 'commute' ? wardrobeCommuteOutfit : scenario === 'sport' ? wardrobeSportOutfit : wardrobeCasualOutfit : undefined, status: scenario === 'pending' ? 'pending' : scenario === 'image-failed' ? 'failed' : personaId === 'lin' && ['default', 'failure', 'commute', 'sport'].includes(scenario) ? 'ready' : 'none' }} />
  </div>
}

function WorldSurface({ persona, onNavigate }: { persona: PlaygroundPersona; onNavigate?: (tab: PlaygroundTabId) => void }) {
  const [tab, setTab] = useState<WorldTab>('moments')
  const [controlsTarget, setControlsTarget] = useState<HTMLDivElement | null>(null)
  const fixtures = useMemo(() => worldPreviewFixtures(persona), [persona])
  const previewPanels: Partial<Record<WorldTab, ReactNode>> = {
    moments: (
      <MomentsExperienceCandidate previewData={momentsPreviewForPersona(persona)} />
    ),
    journal: (
      <JournalExperienceCandidate key={persona.id} personaId={persona.id} />
    ),
    keepsakes: (
      <KeepsakesExperienceCandidate key={persona.id} personaId={persona.id} />
    ),
    wardrobe: (
      <WardrobeCandidate assets={fixtures.wardrobe} personaId={persona.id} />
    ),
    culture: (
      <CultureExperienceCandidate key={persona.id} personaId={persona.id} />
    ),
    home: (
      <HomeExperienceCandidate key={persona.id} personaId={persona.id} />
    ),
    cast: (
      <ContactsExperienceCandidate key={persona.id} personaId={persona.id} />
    ),
    footprints: (
      <FootprintsExperienceCandidate key={persona.id} personaId={persona.id} />
    ),
  }
  const refreshLabel = ({ moments: '刷新朋友圈', journal: '刷新日记', keepsakes: '刷新礼物', assets: '刷新衣柜', wardrobe: '刷新衣柜', culture: '刷新文化角', home: '刷新家居', cast: '刷新通讯录', footprints: '刷新足迹' } as const)[tab]
  return (
    <WorldCandidateControlsTarget.Provider value={controlsTarget}>
      <div ref={setControlsTarget} className="mb-4 min-w-0" data-testid="world-candidate-controls" />
    <SurfaceViewport>
      <div className="relative flex h-full min-h-0 flex-col overflow-hidden" style={{ background: 'var(--bg-primary)' }} data-testid="playground-world-experience" data-persona-id={persona.id}>
        <div className="relative z-[1] min-h-0 flex-1">
          <WorldHub
            tab={tab}
            onTabChange={setTab}
            onClose={noop}
            onOpenSession={noop}
            roleId={persona.id}
            profileTestId="playground-moments-profile"
            profile={{
              name: persona.name,
              description: persona.blurb,
              statusSummary: '刚收拾完上午的杂事，心情挺轻松，正打算去窗边吹会儿风。',
              avatarSrc: PERSONA_VISUALS[persona.id]?.avatarSrc,
              bannerSrc: PERSONA_VISUALS[persona.id]?.bannerSrc,
              themeColor: PERSONA_VISUALS[persona.id]?.themeColor,
              statusMetrics: { mood: 82, energy: 74, socialNeed: 65, relationshipSignal: 12, relationshipPhase: 'rapport' },
            }}
            previewTimeline={{
              roleId: persona.id,
              date: '2026-11-22',
              theme: '慢半拍的晴朗一天',
              currentSlotIndex: 1,
              slots: [
                { hour: 9, minute: 30, timeStr: '09:30', activity: '泡了一壶热茶顺手理桌面', mood: '安稳', location: '书桌边', type: 'activity', status: 'past', scheduledAt: Date.UTC(2026, 10, 22, 1, 30) },
                { hour: 14, minute: 0, timeStr: '14:00', activity: '靠在窗边翻几页随笔', mood: '轻松', location: '窗边', type: 'moment', status: 'current', scheduledAt: Date.UTC(2026, 10, 22, 6, 0) },
                { hour: 19, minute: 0, timeStr: '19:00', activity: '出门散步顺便买点晚饭', mood: '期待', location: '街角小店', type: 'activity', status: 'upcoming', scheduledAt: Date.UTC(2026, 10, 22, 11, 0) },
              ],
            }}
            recentByRole={{}}
            momentsPreview={momentsPreviewForPersona(persona)}
            momentsAppearance="alice-feed"
            showSocialActions
            compactClosedComposer
            enableImagePreview
            hideMomentsHeader
            previewPanels={previewPanels}
            toolbarAction={<WorldCandidateRefresh key={tab} label={refreshLabel} />}
          />
        </div>
      </div>
    </SurfaceViewport>
    </WorldCandidateControlsTarget.Provider>
  )
}

function SettingsSurface({ persona, onPersonaChange, scenario, onScenarioChange, onNavigate }: { persona: PlaygroundPersona; onPersonaChange: (personaId: string) => void; scenario: SettingsScenario; onScenarioChange: (scenario: SettingsScenario) => void; onNavigate?: (tab: PlaygroundTabId) => void }) {
  const [controlsTarget, setControlsTarget] = useState<HTMLDivElement | null>(null)
  return <PlaygroundCandidateControlsTarget.Provider value={controlsTarget}>
    <div ref={setControlsTarget} className="mb-4 min-w-0 empty:hidden" data-testid="settings-candidate-controls" />
    <SurfaceViewport testId="settings-surface-candidate">
      <SettingsExperienceCandidate
        memoryDetail={<MemorySurface />}
        companionDetail={scenario === 'role-shelf' ? <RoleShelfFixture persona={persona} onPersonaChange={onPersonaChange} /> : undefined}
        initialSection={scenario === 'memory-management' ? 'memory' : scenario === 'role-shelf' ? 'companion' : undefined}
        onOpenRoleShelf={() => onScenarioChange('role-shelf')}
        onClose={onNavigate ? () => onNavigate('chat') : undefined}
      />
    </SurfaceViewport>
  </PlaygroundCandidateControlsTarget.Provider>
}

/** 设置页中的角色架候选：只展示切换关系，不连接真实角色列表或写入主角状态。 */
function RoleShelfFixture({ persona, onPersonaChange }: { persona: PlaygroundPersona; onPersonaChange: (personaId: string) => void }) {
  return <div data-testid="settings-role-shelf-fixture">
    <CharacterShelfContent characters={PLAYGROUND_PERSONAS.map(option => ({ id: option.id, name: option.name, description: option.blurb + ' · ' + option.detail }))}
      activeId={persona.id} onSelect={onPersonaChange} optionTestIdPrefix="settings-persona-option" />
  </div>
}

type MemoryScenario = 'list' | 'long' | 'empty' | 'sensitive' | 'editing'

const LONG_MEMORY_CONTENT = [
  '在讨论一款需要长期使用的产品时，我希望先把真实使用场景、用户正在完成的任务和最容易被打断的环节说清楚，再决定页面里应该出现哪些信息。不要因为某个组件已经存在，就把它放进当前页面；也不要为了让页面显得完整，添加没有明确用途的入口。对低频能力，我更偏好能在需要时找到、平时不占据注意力的安排。',
  '当我给出截图或指出一个布局问题时，请以我指向的区域为准，先确认是内容层级、对齐、间距还是交互状态出了问题。改动前说明依据，改动后展示实际效果。如果正文很长，应允许它自然换行并保留段落，不要截断成省略号，也不要让日期和操作按钮挤占下一行。鼠标移入和移出时，正文的位置与卡片高度应保持稳定。',
  '我关心的不只是某个静态画面是否整齐，还包括连续操作时是否顺手：阅读之后可以直接编辑，取消后能回到原来的内容，删除前能明确确认，切换主题和缩窄窗口后仍然可读。这些偏好适用于日常协作，但不应被理解为每次回答都要附上一套流程说明。',
].join('\n\n')

/**
 * 预览态只演示长期记忆的用户信息架构；Debug 开关和来源全部停留在 Renderer fixture。
 * 生产记忆仍不具备可展示 provenance，不能借这个候选伪造生产事实。
 */
function MemorySurface({ onNavigate, onOpenMemorySettings }: { onNavigate?: (tab: PlaygroundTabId) => void; onOpenMemorySettings?: () => void }) {
  const [scenario, setScenario] = useState<MemoryScenario>('list')
  const [group, setGroup] = useState<MemoryPreviewGroup>('identity')
  const [scenarioGroup, setScenarioGroup] = useState<MemoryPreviewGroup>('identity')
  const [debugEnabled, setDebugEnabled] = useState(false)
  const [showSource, setShowSource] = useState(false)
  const scenarios: Array<{ id: MemoryScenario; label: string }> = [
    { id: 'list', label: '清单' }, { id: 'long', label: '长记忆' },
    { id: 'empty', label: '空态' }, { id: 'sensitive', label: '敏感项' },
    { id: 'editing', label: '纠正记忆' },
  ]
  const memories = useMemo(() => {
    if (scenario === 'empty') return []
    const entries = MEMORY_PREVIEW_GROUPS.flatMap((item) => item.memories.map((memory, index) => ({
      ...memory,
      category: MEMORY_GROUPS.find((definition) => definition.id === item.id)!.category,
      content: scenario === 'long' && index === 0 ? LONG_MEMORY_CONTENT : memory.content,
    })))
    return scenario === 'sensitive'
      ? [...entries, { ...SENSITIVE_MEMORY_FIXTURE, category: MEMORY_GROUPS.find((item) => item.id === scenarioGroup)!.category }]
      : entries
  }, [scenario, scenarioGroup])
  const editingId = MEMORY_PREVIEW_GROUPS.find((item) => item.id === group)?.memories[0]?.id

  return <div className="space-y-2">
    <PlaygroundCandidateControls><div className="flex flex-wrap items-center gap-2">
      <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>状态样张</span>
      <PlaygroundStateSwitcher ariaLabel="记忆页面场景" items={scenarios} value={scenario}
        onChange={(id) => { setScenario(id); setScenarioGroup(group) }} />
      <ActionButton variant={debugEnabled ? 'default' : 'plain'} role="switch" aria-checked={debugEnabled} aria-label="Debug 模式" data-testid="memory-debug-mode"
        onClick={() => { setDebugEnabled(!debugEnabled); setShowSource(false) }}
        className="ml-auto">Debug {debugEnabled ? '开' : '关'}</ActionButton>
      {debugEnabled && <ActionButton variant={showSource ? 'default' : 'plain'} role="switch" aria-checked={showSource} aria-label="查看来源" data-testid="memory-show-source"
        onClick={() => setShowSource(!showSource)}>查看来源</ActionButton>}
      {onNavigate && <ActionButton variant="plain" data-testid="memory-open-settings"
        onClick={() => { onNavigate('settings'); onOpenMemorySettings?.() }}>去设置 <ArrowRight size={11} className="ml-1 inline" /></ActionButton>}
    </div></PlaygroundCandidateControls>
    <div className="playground-memory-candidate" data-testid="memory-surface-candidate">
      <MemoryPanel key={scenario} onClose={noop} previewMemories={memories} previewEvidence={MEMORY_PREVIEW_EVIDENCE}
        previewCompact previewManagement previewGroup={group} onPreviewGroupChange={setGroup}
        previewShowSource={debugEnabled && showSource} previewEditingId={scenario === 'editing' ? editingId : undefined}
        previewEditable previewHideFooter />
    </div>
  </div>
}
type SettingsScenario = 'settings' | 'memory-management' | 'role-shelf'

interface SurfaceBaselinePanelProps {
  initialSurface?: SurfaceId
  persona?: PlaygroundPersona
  onPersonaChange?: (personaId: string) => void
  settingsScenario?: SettingsScenario
  onSettingsScenarioChange?: (scenario: SettingsScenario) => void
  onNavigate?: (tab: PlaygroundTabId) => void
}

export function SurfaceBaselinePanel({ initialSurface, persona, onPersonaChange, settingsScenario, onSettingsScenarioChange, onNavigate }: SurfaceBaselinePanelProps = {}) {
  const activePersona = persona ?? PLAYGROUND_PERSONAS[0]
  const handlePersonaChange = onPersonaChange ?? noop
  const activeSettingsScenario = settingsScenario ?? 'settings'
  const handleSettingsScenarioChange = onSettingsScenarioChange ?? noop
  const [surface, setSurface] = useState<SurfaceId>(initialSurface ?? 'chat')
  const fixedSurface = initialSurface !== undefined

  return (
    <div className="playground-experience-panel w-full space-y-4" data-testid="surface-baseline-panel" data-layout-profile={surface === 'chat' ? 'chat' : surface === 'settings' || surface === 'memory' ? 'settings' : surface === 'world' ? 'world' : 'workspace'} style={layoutProfileStyle(surface === 'chat' ? 'chat' : surface === 'settings' || surface === 'memory' ? 'settings' : surface === 'world' ? 'world' : 'workspace')}>
      {!fixedSurface && <div data-playground-switcher role="tablist" aria-label="页面基线分区">
        {SURFACES.map((item) => {
          const selected = item.id === surface
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setSurface(item.id)}
              className="rounded-t-md px-3 py-2 text-xs transition"
            >
              {item.label}
            </button>
          )
        })}
      </div>}

      <div className="min-w-0">
        {surface === 'chat' && <ChatSurface persona={activePersona} onNavigate={onNavigate} onOpenRoleShelf={() => { onNavigate?.('settings'); handleSettingsScenarioChange('role-shelf') }} />}
        {surface === 'sidebar' && <SidebarSurface />}
        {surface === 'dock' && <DockSurface />}
        {surface === 'world' && <WorldSurface persona={activePersona} onNavigate={onNavigate} />}
        {surface === 'memory' && <MemorySurface onNavigate={onNavigate} onOpenMemorySettings={() => handleSettingsScenarioChange('memory-management')} />}
        {surface === 'settings' && <SettingsSurface persona={activePersona} onPersonaChange={handlePersonaChange} scenario={activeSettingsScenario} onScenarioChange={handleSettingsScenarioChange} onNavigate={onNavigate} />}
      </div>
    </div>
  )
}
