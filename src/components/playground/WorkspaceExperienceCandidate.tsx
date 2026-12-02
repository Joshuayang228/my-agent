import { useCallback, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { ArrowUp, FileText, FolderOpen, Globe, GitCompare, PanelRight, TerminalSquare } from 'lucide-react'
import { type FileBrowserPreviewData, type FileBrowserPreviewFile } from '../FileBrowser'
import { useWorkspaceFilesState, WorkspaceFilesPanel } from '../chat/right-dock/WorkspaceFilesPanel'
import { ReviewPanel } from '../chat/right-dock/ReviewPanel'
import { BrowserPanel, type BrowserPanelPreviewResolution } from '../chat/right-dock/BrowserPanel'
import { TerminalPanel } from '../chat/right-dock/TerminalPanel'
import { SideChatPanel } from '../chat/right-dock/SideChatPanel'
import { WorkspaceDockHeader } from '../chat/right-dock/WorkspaceDockHeader'
import { MarkdownRenderer } from '../MarkdownRenderer'
import { type TabStripItem } from '../foundation/TabStrip'
import { IconButton } from '../foundation/IconButton'
import { TextField } from '../foundation/TextField'
import type { PptxSlideData, SpreadsheetSheetData } from '../chat/right-dock/preview/annotation-format'
import teaImage from '../../assets/playground/moment-tea-by-window.jpg'
import { LAYOUT_CLASSES, layoutProfileStyle } from '../../shared/content-layout'
import { MessageCircle } from 'lucide-react'

const VIEWS = [
  { id: 'review', label: '审阅', icon: GitCompare, scenes: ['行内差异', '并排差异', '多文件', '无变更'] },
  { id: 'browser', label: '浏览器', icon: Globe, scenes: ['本地开发', '网页', '窄屏网页', '加载中', '加载失败'] },
  { id: 'files', label: '文件', icon: FileText, scenes: ['Excel 表格', 'HTML 批注', 'Word 文档', 'PDF 文档', 'PPT 幻灯片', 'Markdown', '代码', '图片', '空目录', '无法预览'] },
  { id: 'terminal', label: '终端', icon: TerminalSquare, scenes: ['输出', '运行中', '报错', '多终端'] },
  { id: 'chat', label: '侧边聊天', icon: MessageCircle, scenes: ['空态', '对话', '生成中', '发送失败'] },
] as const

type View = typeof VIEWS[number]['id']
type ToolView = Exclude<View, 'files'>
type ToolTab = { id: number; view: ToolView; scene: string; ordinal: number }

const markdown = '# 项目笔记\n\n## 本周安排\n\n- 整理资料\n- 核对页面细节\n\n> 先把结构收干净，再谈修饰；直体中文阅读更舒展。\n\n| 文件 | 内容 |\n| --- | --- |\n| notes.md | 项目说明 |\n| theme.ts | 主题配置 |'
const before = "export const theme = {\n  name: 'dark',\n  spacing: 12,\n}"
const after = "export const theme = {\n  name: 'mist',\n  spacing: 16,\n}"
const notesBefore = '# 项目笔记\n\n整理资料。'
const notesAfter = '# 项目笔记\n\n整理资料，并核对页面。'
const browserDocument = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0;font:14px system-ui;color:#25312d;background:#fff}header{padding:18px 22px;border-bottom:1px solid #ddd}main{padding:24px;max-width:680px;margin:auto}h1{font-size:24px}img{width:100%;max-height:240px;object-fit:cover;border-radius:6px}p{line-height:1.8;color:#59635e}a{color:#167250}</style><header>日常笔记</header><main><h1>窗边的一杯茶</h1><p>周五，整理手边的资料，也给自己留一点空白。</p><img src="${new URL(teaImage, window.location.href).href}" alt="窗边的茶与笔记"><h2>今天的记录</h2><p>把想法记下来，慢慢整理成可以回看的笔记。</p><a href="#reading">继续阅读</a><h2 id="reading">下一页</h2><p>用更简单的方式保留日常。</p></main></html>`

const sampleSheets: SpreadsheetSheetData[] = [
  {
    name: 'Q4预算汇总',
    rows: [
      ['部门', '预算(万)', '实际支出(万)', '偏差', '负责人', '状态'],
      ['产品研发', '120.0', '114.5', '-5.5', '林舟', '正常'],
      ['视觉设计', '45.0', '52.8', '+7.8', '周予', '超支待核对'],
      ['模型评测', '38.0', '36.2', '-1.8', '陈安', '正常'],
      ['基础设施', '60.0', '64.0', '+4.0', '陆明', '需复盘'],
      ['合计', '263.0', '267.5', '+4.5', '-', '关注'],
    ],
  },
  {
    name: '月度明细',
    rows: [
      ['月份', 'API 消耗(万)', '算力租赁(万)', '备注'],
      ['10 月', '11.2', '8.5', '日常评测'],
      ['11 月', '14.8', '9.2', '双十一压测扩容'],
      ['12 月', '10.2', '8.5', '常规基线'],
    ],
  },
]

const sampleHtmlDocument = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 36px 40px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
    color: #f8fafc;
    background:
      radial-gradient(circle at 80% 20%, rgba(56, 189, 248, 0.14), transparent 46%),
      radial-gradient(circle at 18% 85%, rgba(16, 185, 129, 0.10), transparent 42%),
      #0b1120;
  }
  .eyebrow {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: #60a5fa;
    margin-bottom: 14px;
  }
  h1 {
    margin: 0 0 18px;
    font-size: 38px;
    font-weight: 800;
    line-height: 1.18;
    letter-spacing: -0.02em;
    max-width: 14ch;
  }
  .subtitle {
    margin: 0 0 28px;
    font-size: 16px;
    line-height: 1.65;
    color: #94a3b8;
    max-width: 38ch;
  }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .btn-primary {
    border: 0;
    border-radius: 8px;
    padding: 9px 16px;
    font-size: 13px;
    font-weight: 600;
    color: #0b1120;
    background: #38bdf8;
    cursor: pointer;
  }
  .btn-secondary {
    border: 1px solid rgba(148, 163, 184, 0.28);
    border-radius: 8px;
    padding: 8px 15px;
    font-size: 13px;
    font-weight: 500;
    color: #cbd5e1;
    background: rgba(15, 23, 42, 0.65);
    cursor: pointer;
  }
</style>
</head>
<body>
  <main id="release-card">
    <div class="eyebrow">&gt; L2-Workshop · 自动化工程 + 测试执行 + 结果校验</div>
    <h1 id="hero-title">AI 测试执行与结果分析</h1>
    <p class="subtitle">过程可控 · 结果可验 · 资产可复用。开启右上角「批注」后点击页面元素即可直接向对话发送修改意见。</p>
    <div class="actions">
      <button type="button" class="btn-primary" id="primary-cta">查看执行报告</button>
      <button type="button" class="btn-secondary" id="secondary-cta">切换源码视图</button>
    </div>
  </main>
</body>
</html>`

const sampleDocxHtml = `
<h1>产品迭代评审纪要（Q4）</h1>
<p>本次评审围绕右侧工作区的办公文档内嵌阅读与精准批注回传展开，目标是减少来回切换外部应用的割裂感。</p>
<h2>一、核心结论</h2>
<ul>
  <li>Excel 表格支持多工作表切换与矩形单元格框选，发送时自动附带坐标与 Markdown 表格切片。</li>
  <li>HTML 预览保持沙箱隔离，通过受控拾取脚本获取 CSS 选择器并支持批注直达对话。</li>
  <li>Word 与 PDF 优先保证清晰阅读与快速划词/按页批注，复杂排版可一键调用系统应用打开。</li>
</ul>
<h2>二、里程碑排期</h2>
<table>
  <thead><tr><th>阶段</th><th>交付内容</th><th>负责人</th></tr></thead>
  <tbody>
    <tr><td>Phase P0</td><td>Playground 隔离交互样张与单元测试验收</td><td>前端体验组</td></tr>
    <tr><td>Phase P1</td><td>主进程真实解析 IPC 与正式右侧工作区回流</td><td>桌面底座组</td></tr>
  </tbody>
</table>
`

const samplePdfPages = [
  {
    pageNumber: 1,
    fallbackText: 'My Agent 技术白皮书 · 第 1 页\n\n摘要：\n本报告汇总了桌面端 AI 伙伴在本地文件协作、多模态视觉理解与沙箱安全边界上的架构实践。\n\n目录：\n1. 本地工作区与沙箱隔离原则\n2. 办公文档结构化解析与批注协议\n3. 评测基准与回归门禁',
  },
  {
    pageNumber: 2,
    fallbackText: 'My Agent 技术白皮书 · 第 2 页\n\n二、办公文档结构化解析与批注协议\n\n• 电子表格：单表预览上限 500 行 × 50 列，支持拖拽框选坐标（如 Sheet1!B2:D5）并序列化为紧凑 Markdown 切片。\n• Word 文档：语义转换为安全白名单 HTML，剥离脚本与危险协议。\n• PDF 文档：按页浏览并支持针对具体页码向对话发起追问或摘要请求。',
  },
  {
    pageNumber: 3,
    fallbackText: 'My Agent 技术白皮书 · 第 3 页\n\n三、质量门禁与验收指标\n\n所有新增 IPC 必须满足四处同步与路径防穿越校验；新增预览交互均先在 Playground 隔离验收四态（默认态、交互态、空态、错误态），经确认后再回流正式产品面。',
  },
]

const samplePptxSlides: PptxSlideData[] = [
  {
    slideNumber: 1,
    title: 'My Agent 右侧工作区演进路线',
    bullets: [
      '从「只读代码/文本预览」升级为「全媒介阅读 + 精准指代批注闭环」',
      '对标 Codex 桌面端工作区：富文档渲染、元素/选区批注、多条批注草稿篮与行级 Diff 审阅',
      '坚持 Playground P0 隔离验收 → 确认 → P1 正式回流门禁',
    ],
    notes: '开场用 1 分钟强调：重点不是堆砌编辑器，而是缩短「发现问题 → 精准告诉 AI 改哪里」的距离。',
  },
  {
    slideNumber: 2,
    title: 'Batch A：五类文档内嵌渲染与批注草稿篮',
    bullets: [
      'Excel/CSV：多 Sheet + 拖拽框选矩形区域，自动输出坐标与 Markdown 表格切片',
      'HTML：保持 sandbox=allow-scripts 安全边界，点选 DOM 提取 CSS Selector',
      'Word / PDF / PPT：清晰语义阅读 + 划词/按页批注，支持先攒多条再一键汇总发送',
    ],
    notes: '重点演示 Excel 框选 B2:D4 和跨文件批注草稿篮一键汇总发送。',
  },
  {
    slideNumber: 3,
    title: 'Batch B / C：浏览器视觉试调与 Diff 行级审阅',
    bullets: [
      'Batch B：HTML 区域框选 + Adjust 样式临时试调 + localhost 受控预览批注',
      'Batch C：Git 未提交/分支 Diff 切换、行级 + 号批注、单文件与单 Hunk 级 Stage/Revert',
    ],
    notes: '强调每一批都是独立可验收、完整闭环的版本交付。',
  },
]

const ALL_PREVIEW_FILES: Record<string, FileBrowserPreviewFile> = {
  'reports/Q4-budget.xlsx': { path: 'reports/Q4-budget.xlsx', kind: 'spreadsheet', sheets: sampleSheets },
  'preview/release-card.html': { path: 'preview/release-card.html', kind: 'text', content: sampleHtmlDocument, languageHint: 'html' },
  'docs/Q4-review-notes.docx': {
    path: 'docs/Q4-review-notes.docx',
    kind: 'docx',
    html: sampleDocxHtml,
    notices: ['语义富文本预览模式；如需校对原始分页排版，可点击右上角用系统应用打开。'],
  },
  'docs/my-agent-whitepaper.pdf': { path: 'docs/my-agent-whitepaper.pdf', kind: 'pdf', pages: samplePdfPages },
  'decks/workspace-roadmap.pptx': { path: 'decks/workspace-roadmap.pptx', kind: 'pptx', slides: samplePptxSlides },
  'notes.md': { path: 'notes.md', kind: 'text', content: markdown, languageHint: 'markdown' },
  'theme.ts': { path: 'theme.ts', kind: 'text', content: "export const theme = {\n  name: 'mist',\n  spacing: 16,\n}\n", languageHint: 'typescript' },
  'window.jpg': { path: 'window.jpg', kind: 'image', dataUrl: teaImage, mimeType: 'image/jpeg' },
  'archive.zip': { path: 'archive.zip', kind: 'unsupported', reason: '此压缩包文件暂不支持内嵌预览。' },
}

const SCENE_INITIAL_PATH: Record<string, string> = {
  'Excel 表格': 'reports/Q4-budget.xlsx',
  'HTML 批注': 'preview/release-card.html',
  'Word 文档': 'docs/Q4-review-notes.docx',
  'PDF 文档': 'docs/my-agent-whitepaper.pdf',
  'PPT 幻灯片': 'decks/workspace-roadmap.pptx',
  Markdown: 'notes.md',
  代码: 'theme.ts',
  图片: 'window.jpg',
  无法预览: 'archive.zip',
}

function buildFilePreviewData(scene: string): FileBrowserPreviewData {
  if (scene === '空目录') {
    return { projectLabel: 'my-agent', tree: [], files: {} }
  }
  const tree = [
    { name: 'notes.md', path: 'notes.md', isDir: false },
    { name: 'theme.ts', path: 'theme.ts', isDir: false },
    { name: 'window.jpg', path: 'window.jpg', isDir: false },
    { name: 'archive.zip', path: 'archive.zip', isDir: false },
    { name: 'Q4-budget.xlsx', path: 'reports/Q4-budget.xlsx', isDir: false },
    { name: 'release-card.html', path: 'preview/release-card.html', isDir: false },
    { name: 'Q4-review-notes.docx', path: 'docs/Q4-review-notes.docx', isDir: false },
    { name: 'my-agent-whitepaper.pdf', path: 'docs/my-agent-whitepaper.pdf', isDir: false },
    { name: 'workspace-roadmap.pptx', path: 'decks/workspace-roadmap.pptx', isDir: false },
  ]
  return {
    projectLabel: 'my-agent',
    tree,
    files: ALL_PREVIEW_FILES,
    initialPath: SCENE_INITIAL_PATH[scene],
    onOpenExternal: () => {},
  }
}

const THEME_REVIEW_FILE = {
  path: 'theme.ts',
  toolName: 'edit_file',
  updatedAt: 1_764_000_000_000,
  before,
  after,
  unified: "--- theme.ts\n+++ theme.ts\n export const theme = {\n-  name: 'dark',\n-  spacing: 12,\n+  name: 'mist',\n+  spacing: 16,\n }",
  language: 'typescript',
  additions: 2,
  deletions: 2,
} as const

const NOTES_REVIEW_FILE = {
  path: 'notes.md',
  toolName: 'write_file',
  updatedAt: 1_764_000_060_000,
  before: notesBefore,
  after: notesAfter,
  unified: "--- notes.md\n+++ notes.md\n # 项目笔记\n \n-整理资料。\n+整理资料，并核对页面。",
  language: 'markdown',
  additions: 1,
  deletions: 1,
} as const

// 地址仅匹配本地夹具；输入不得进入 srcDoc 或触发外站导航，避免样张越过隔离边界。
function resolvePreviewBrowserAddress(draft: string): BrowserPanelPreviewResolution {
  try {
    const url = new URL(draft.includes('://') ? draft : `https://${draft}`)
    if (!draft.trim() || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('invalid address')
    }
    const matchedNotes = url.origin === 'https://notes.example.com' && url.pathname === '/'
    if (matchedNotes) {
      return { ok: true, address: url.href, state: 'ready', documentHtml: browserDocument }
    }
    const matchedLocal = url.origin === 'http://localhost:5173' && url.pathname === '/'
    if (matchedLocal) {
      return { ok: true, address: url.href, state: 'ready', documentHtml: sampleHtmlDocument }
    }
    return { ok: true, address: url.href, state: 'empty', emptyDescription: '此地址没有本地页面样张。' }
  } catch {
    return { ok: false, error: '请输入有效的 HTTP 或 HTTPS 地址。' }
  }
}

function basename(path: string): string {
  return path.split(/[/\\]/).pop() || path
}

/**
 * 背景：工作区用于检查内容，任务进度和结束状态不属于这五个工具的导航；此前 5 类富文件在展厅绕过真实文件工作区导致视觉断层。
 * 设计意图：全工作区场景统一纳入融合版 1 单排右坞框架（HTML 视觉试调作为 Batch B 候选保持隔离），所有正式面板通过只读 previewData 注入夹具。
 * 关键约束：不调用任何真实 IPC；HTML 视觉试调严格保留在 Playground 候选沙箱，不提前回流到 FileBrowser。
 */
export function WorkspaceDock({
  initialView = 'files',
  initialScene = 'Markdown',
  showChat = false,
  compact = false,
  onClose,
}: {
  initialView?: View
  initialScene?: string
  showChat?: boolean
  compact?: boolean
  onClose?: () => void
}) {
  const [narrow] = useState(compact || !showChat)
  const [open, setOpen] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)
  const [filesHomeOpen, setFilesHomeOpen] = useState(initialView === 'files')
  const [toolTabs, setToolTabs] = useState<ToolTab[]>(() =>
    initialView === 'files' ? [] : [{ id: 1, view: initialView, scene: initialScene, ordinal: 1 }],
  )
  const [activeId, setActiveId] = useState(() => {
    if (initialView === 'files') {
      const initialPath = SCENE_INITIAL_PATH[initialScene]
      return initialPath ? 'file:' + initialPath : 'files-home'
    }
    return 'tool-1'
  })
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [moreDocsOpen, setMoreDocsOpen] = useState(false)
  const [chatDraft, setChatDraft] = useState('')
  const [lastDispatched, setLastDispatched] = useState<string | null>(null)
  const nextId = useRef(2)

  const previewFileData = useMemo(
    () => buildFilePreviewData(initialView === 'files' ? initialScene : 'Markdown'),
    [initialView, initialScene],
  )

  const handleSendToChat = useCallback((text: string) => {
    setLastDispatched(text)
    setChatDraft((prev) => (prev.trim() ? `${prev.trim()}\n\n${text}` : text))
  }, [])

  const rawFilesState = useWorkspaceFilesState({
    projectPath: null,
    previewData: previewFileData,
    onTakeToChat: ({ text }) => handleSendToChat(text),
  })

  const rawOpenFile = rawFilesState.openFile
  const openFileInDock = useCallback(
    (path: string, retry = false) => {
      setFilesHomeOpen(true)
      setActiveId('file:' + path)
      setDrawerOpen(false)
      setMoreDocsOpen(false)
      rawOpenFile(path, retry)
    },
    [rawOpenFile],
  )

  const filesState = useMemo(() => ({ ...rawFilesState, openFile: openFileInDock }), [rawFilesState, openFileInDock])

  const isFilesActive = activeId === 'files-home' || activeId.startsWith('file:')
  const maxVisibleDocs = narrow ? 2 : 3

  const { visibleDocs, overflowDocs } = useMemo(() => {
    const all = filesState.files
    if (all.length <= maxVisibleDocs) return { visibleDocs: all, overflowDocs: [] as typeof all }
    const visibleSet = new Set<string>()
    if (filesState.activePath && all.some((f) => f.path === filesState.activePath)) {
      visibleSet.add(filesState.activePath)
    }
    for (const p of filesState.recentOrder) {
      if (visibleSet.size >= maxVisibleDocs) break
      if (all.some((f) => f.path === p)) visibleSet.add(p)
    }
    for (const f of all) {
      if (visibleSet.size >= maxVisibleDocs) break
      visibleSet.add(f.path)
    }
    return {
      visibleDocs: all.filter((f) => visibleSet.has(f.path)),
      overflowDocs: all.filter((f) => !visibleSet.has(f.path)),
    }
  }, [filesState.files, filesState.activePath, filesState.recentOrder, maxVisibleDocs])

  const docTabItems: TabStripItem[] = useMemo(() => {
    const items: TabStripItem[] = []
    if (filesHomeOpen) {
      if (filesState.files.length === 0) {
        items.push({
          id: 'files-home',
          label: '文件',
          icon: <FolderOpen size={13} />,
          panelId: 'pg-panel-files',
          testId: 'workspace-dock-tab-files',
        })
      } else {
        for (const file of visibleDocs) {
          items.push({
            id: 'file:' + file.path,
            label: basename(file.path),
            icon: <FileText size={13} />,
            panelId: 'pg-panel-files',
            testId: 'workspace-file-preview-tab',
          })
        }
      }
    }
    return items
  }, [filesHomeOpen, filesState.files.length, visibleDocs])

  const toolTabItems: TabStripItem[] = useMemo(
    () =>
      toolTabs.map((tab, idx) => {
        const meta = VIEWS.find((item) => item.id === tab.view)!
        const Icon = meta.icon
        return {
          id: 'tool-' + tab.id,
          label: `${meta.label} ${tab.ordinal}`,
          icon: <Icon size={14} />,
          panelId: 'pg-panel-tool-' + tab.id,
          separatorBefore: idx === 0 && docTabItems.length > 0,
          compactWhenInactive: true,
        }
      }),
    [toolTabs, docTabItems.length],
  )

  const allTabItems = useMemo(() => [...docTabItems, ...toolTabItems], [docTabItems, toolTabItems])

  const closeDocPath = (path: string) => {
    const remaining = filesState.files.filter((file) => file.path !== path)
    const fallbackPath =
      rawFilesState.recentOrder.find((p) => p !== path && remaining.some((f) => f.path === p))
      ?? remaining.at(-1)?.path
      ?? null
    rawFilesState.closeFile(path)
    if (remaining.length === 0) {
      setDrawerOpen(false)
      setMoreDocsOpen(false)
      setFilesHomeOpen(true)
      setActiveId('files-home')
    } else if (activeId === 'file:' + path && fallbackPath) {
      setActiveId('file:' + fallbackPath)
    }
  }

  const selectTab = (id: string) => {
    setMoreDocsOpen(false)
    setActiveId(id)
    if (id.startsWith('file:')) {
      filesState.selectPath(id.slice(5))
    }
  }

  const closeTab = (id: string) => {
    setMoreDocsOpen(false)
    if (id.startsWith('file:')) {
      closeDocPath(id.slice(5))
      return
    }
    if (id === 'files-home') {
      if (toolTabs.length === 0 && onClose) {
        onClose()
        return
      }
      setFilesHomeOpen(false)
      if (toolTabs.length > 0) {
        setActiveId('tool-' + toolTabs[0].id)
      }
      return
    }
    const numId = Number(id.replace('tool-', ''))
    const currentIndex = toolTabs.findIndex((tab) => tab.id === numId)
    const remaining = toolTabs.filter((tab) => tab.id !== numId)
    if (remaining.length === 0 && !filesHomeOpen && onClose) {
      onClose()
      return
    }
    setToolTabs(remaining)
    if (activeId === id) {
      if (remaining.length > 0) {
        setActiveId('tool-' + remaining[Math.max(0, currentIndex - 1)].id)
      } else if (filesHomeOpen) {
        setActiveId(filesState.activePath ? 'file:' + filesState.activePath : 'files-home')
      } else {
        setActiveId('')
      }
    }
  }

  const addTab = (nextView: View) => {
    setMoreDocsOpen(false)
    if (nextView === 'files') {
      setFilesHomeOpen(true)
      if (filesState.files.length > 0) {
        setActiveId('file:' + (filesState.activePath ?? filesState.files[0].path))
        setDrawerOpen(true)
      } else {
        setActiveId('files-home')
      }
      return
    }
    const id = nextId.current++
    const nextScene = nextView === 'browser' ? '网页' : VIEWS.find((item) => item.id === nextView)!.scenes[0]
    setToolTabs((current) => [
      ...current,
      {
        id,
        view: nextView,
        scene: nextScene,
        ordinal: Math.max(0, ...current.filter((tab) => tab.view === nextView).map((tab) => tab.ordinal)) + 1,
      },
    ])
    setActiveId('tool-' + id)
    setDrawerOpen(false)
  }

  const handleToggleDirectory = () => {
    setMoreDocsOpen(false)
    setFilesHomeOpen(true)
    if (filesState.files.length === 0) {
      setActiveId('files-home')
      return
    }
    if (!isFilesActive) {
      setActiveId('file:' + (filesState.activePath ?? filesState.files[0].path))
      setDrawerOpen(true)
      return
    }
    setDrawerOpen((prev) => !prev)
  }

  return (
    <div className="chat-shape-scope flex h-full min-h-0 min-w-0 flex-col" data-testid="workspace-dock-candidate" data-layout-profile="workspace" style={layoutProfileStyle('workspace')}>
      <div className="flex h-full min-h-0 min-w-0 overflow-hidden" style={{ background: 'var(--bg-primary)' }}>
        <div className={showChat && !fullscreen && (narrow || !open) ? 'flex min-w-0 flex-1 flex-col' : 'hidden'} data-testid="workspace-main-chat">
          <div className="flex h-11 select-none items-center justify-between gap-2 border-b px-3 text-[12px]" style={{ borderColor: 'var(--border-subtle)' }}>
            <span>Chat</span>
            <IconButton label={open ? '收起工作区' : '打开工作区'} size={24} aria-expanded={open} onClick={() => { if (open && onClose && allTabItems.length <= 1) onClose(); else setOpen(!open) }}>
              <PanelRight size={16} />
            </IconButton>
          </div>
          <WorkspaceChatShell draft={chatDraft} onDraftChange={setChatDraft} />
        </div>

        <div
          className={open ? `flex min-w-0 flex-col ${showChat && !fullscreen ? 'border-l' : ''}` : 'hidden'}
          style={{
            width: showChat && narrow && !fullscreen ? 'min(380px, 65%)' : '100%',
            borderColor: 'var(--border-subtle)',
            background: 'color-mix(in srgb, var(--bg-primary) 55%, var(--bg-secondary))',
          }}
          data-testid="workspace-tool-panel"
        >
          <WorkspaceDockHeader
            showDirectoryToggle={filesState.files.length > 0}
            drawerOpen={drawerOpen}
            onToggleDirectory={handleToggleDirectory}
            tabItems={allTabItems}
            activeTabId={activeId}
            tabItemTestId="workspace-open-tab"
            onSelectTab={selectTab}
            onCloseTab={closeTab}
            overflowDocs={overflowDocs.map((file) => ({
              path: file.path,
              name: basename(file.path),
              active: isFilesActive && activeId === 'file:' + file.path,
            }))}
            allDocs={filesState.files.map((file) => ({
              path: file.path,
              name: basename(file.path),
              active: isFilesActive && activeId === 'file:' + file.path,
            }))}
            moreDocsOpen={moreDocsOpen}
            onMoreDocsOpenChange={setMoreDocsOpen}
            onSelectDocPath={(path) => selectTab('file:' + path)}
            onCloseDocPath={closeDocPath}
            toolMenuItems={VIEWS.map(({ id, label, icon: Icon }) => ({ id, label, icon: <Icon size={14} /> }))}
            toolMenuTestId="workspace-add-tab"
            onAddTool={(id) => addTab(id as View)}
            fullscreen={fullscreen}
            onToggleFullscreen={() => setFullscreen((prev) => !prev)}
            fullscreenTestId="workspace-fullscreen-toggle"
          />

          {!allTabItems.length && (
            <p className="m-auto text-[12px]" style={{ color: 'var(--text-muted)' }}>
              没有打开的内容
            </p>
          )}

          {lastDispatched && (
            <div
              className="shrink-0 border-b px-3 py-1.5 text-[11px]"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }}
              data-testid="workspace-annotation-dispatched"
            >
              已注入对话草稿（切到「窄栏」可同时查看左侧对话输入框）：{lastDispatched.split('\n')[0]}
            </div>
          )}

          {filesHomeOpen && (
            <div
              id="pg-panel-files"
              role="tabpanel"
              aria-label={filesState.activeFile ? basename(filesState.activeFile.path) : '文件'}
              hidden={!isFilesActive}
              className={isFilesActive ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'hidden'}
            >
              <WorkspaceFilesPanel
                projectPath={null}
                previewData={previewFileData}
                externalState={filesState}
                headless
                drawerOpen={drawerOpen}
                onDrawerOpenChange={setDrawerOpen}
                onTakeToChat={({ text }) => handleSendToChat(text)}
              />
            </div>
          )}

          {toolTabs.map((tab) => {
            const label = `${VIEWS.find((item) => item.id === tab.view)!.label} ${tab.ordinal}`
            const active = activeId === 'tool-' + tab.id
            return (
              <div
                key={tab.id}
                id={'pg-panel-tool-' + tab.id}
                role="tabpanel"
                aria-label={label}
                hidden={!active}
                className={active ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'hidden'}
              >
                {tab.view === 'review' && <ReviewSample scene={tab.scene} />}
                {tab.view === 'browser' && <BrowserSample scene={tab.scene} />}
                {tab.view === 'terminal' && <TerminalSample scene={tab.scene} onTakeToChat={({ text }) => handleSendToChat(text)} />}
                {tab.view === 'chat' && <SideChatSample scene={tab.scene} />}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function ReviewSample({ scene }: { scene: string }) {
  const files = scene === '无变更'
    ? []
    : scene === '多文件'
      ? [THEME_REVIEW_FILE, NOTES_REVIEW_FILE]
      : [THEME_REVIEW_FILE]
  return (
    <ReviewPanel
      sessionId={null}
      previewData={{
        files,
        initialMode: scene === '并排差异' ? 'split' : 'unified',
        fileSelector: 'select',
      }}
    />
  )
}

function BrowserSample({ scene }: { scene: string }) {
  const initialState = scene === '加载中'
    ? 'loading'
    : scene === '加载失败'
      ? 'error'
      : scene === '无样张'
        ? 'empty'
        : 'ready'

  const isLocal = scene === '本地开发'

  return (
    <BrowserPanel
      previewData={{
        initialAddress: isLocal ? 'http://localhost:5173/' : 'https://notes.example.com/',
        initialState,
        documentHtml: isLocal ? sampleHtmlDocument : browserDocument,
        maxFrameWidth: scene === '窄屏网页' ? 320 : undefined,
        iframeTitle: isLocal ? '本地开发预览样张' : '浏览器网页样张',
        emptyDescription: '此地址没有本地页面样张。',
        errorTitle: '无法打开此页面',
        errorDescription: '此页面暂时无法打开',
        resolveAddress: resolvePreviewBrowserAddress,
      }}
    />
  )
}

function WorkspaceChatShell({ draft = '', onDraftChange }: { draft?: string; onDraftChange?: (value: string) => void }) {
  const [internalInput, setInternalInput] = useState('')
  const input = onDraftChange ? draft : internalInput
  const setInput = onDraftChange ?? setInternalInput
  const [messages, setMessages] = useState(['帮我看看 theme.ts 的间距调整。'])
  const canSend = Boolean(input.trim())
  return <>
    <div className="min-h-0 flex-1 space-y-4 overflow-auto p-3 text-[12px] leading-6">{messages.map((message, index) => <div key={index} className="break-words"><MarkdownRenderer content={message} /></div>)}<p style={{ color: 'var(--text-muted)' }}>可以在右侧框选表格、点选 HTML 元素或划选文档写批注并发送到此处。</p></div>
    <form className="chat-composer-card mx-2.5 mb-2.5 mt-1 flex items-end gap-2 rounded-[var(--radius-lg)] border px-2.5 py-2" onSubmit={(event) => { event.preventDefault(); if (input.trim()) { setMessages((current) => [...current, input.trim()]); setInput('') } }}>
      <TextField appearance="embedded" multiline aria-label="主对话样张消息" rows={2} className="min-w-0 flex-1 resize-none !text-[12.5px]" placeholder="继续对话…" value={input} onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setInput(event.target.value)} />
      <IconButton
        type="submit"
        label="发送主对话样张"
        size={28}
        className="!rounded-full transition"
        style={{
          background: canSend ? 'var(--accent-emphasis)' : 'var(--bg-tertiary)',
          color: canSend ? 'var(--bg-primary)' : 'var(--text-muted)',
        }}
        disabled={!canSend}
      >
        <ArrowUp size={14} />
      </IconButton>
    </form>
  </>
}

function TerminalSample({ scene, onTakeToChat }: { scene: string; onTakeToChat?: (opts: { text: string }) => void }) {
  const sessionOneLines = scene === '报错'
    ? ['$ npm run check', 'Error: missing script: check', '退出码 1']
    : scene === '运行中'
      ? ['$ npm run dev', 'VITE ready', 'Local: http://127.0.0.1:5174/']
      : ['$ npm run test', 'Test Files  4 passed', 'Tests       12 passed', '退出码 0']
  const sessionOneStatus = scene === '报错'
    ? ('error' as const)
    : scene === '运行中'
      ? ('running' as const)
      : ('success' as const)
  const sessions = scene === '多终端'
    ? [
        { id: '1', label: '终端 1', lines: sessionOneLines, status: sessionOneStatus },
        { id: '2', label: '终端 2', lines: ['$ git status --short', ' M src/theme.ts'], status: 'idle' as const },
      ]
    : [{ id: '1', label: '终端 1', lines: sessionOneLines, status: sessionOneStatus }]

  return (
    <TerminalPanel
      projectPath={null}
      onTakeToChat={onTakeToChat}
      previewData={{
        projectLabel: 'my-agent',
        sessions,
        labels: { input: '终端样张命令', run: '运行样张命令', stop: '停止运行' },
        onRunCommand: (_sessionId, command) => {
          if (command === 'clear') return { lines: [], clear: true }
          if (command === 'help') return { lines: ['样张命令：help、pwd、clear'] }
          if (command === 'pwd') return { lines: ['/workspace/my-agent'] }
          return { lines: ['隔离样张不执行系统命令。'] }
        },
      }}
    />
  )
}

function SideChatSample({ scene }: { scene: string }) {
  const initialMessages = scene === '空态'
    ? []
    : [
        { id: 'sc-u-1', role: 'user' as const, content: '这里的 spacing 变化会影响哪里？', timestamp: 1_764_000_000_000 },
        ...(scene === '发送失败'
          ? []
          : [{ id: 'sc-a-1', role: 'assistant' as const, content: '从 12 调整到 16，会增加使用该间距值的元素之间的留白。', timestamp: 1_764_000_010_000 }]),
      ]
  return (
    <SideChatPanel
      parentSessionId={null}
      projectPath={null}
      previewData={{
        focusLabel: 'theme.ts',
        initialMessages,
        initialSending: scene === '生成中',
        initialError: scene === '发送失败' ? '消息未发送' : null,
        mockReply: () => '样张回复：可以结合右侧内容继续讨论这一处调整。',
        mockRetryReply: '样张回复：这处变化影响布局留白。',
      }}
    />
  )
}

export function WorkspaceExperienceCandidate() {
  const [view, setView] = useState<View>('review')
  const [scene, setScene] = useState<string>('行内差异')
  const [narrow, setNarrow] = useState(false)
  return <div className={LAYOUT_CLASSES.section} data-testid="workspace-experience-candidate" data-layout-profile="workspace" style={layoutProfileStyle('workspace')}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div data-playground-switcher role="tablist" aria-label="工作区功能">
        {VIEWS.map(({ id, label, icon: Icon, scenes }) => <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => { setView(id); setScene(scenes[0]) }}>{<Icon size={14} />}{label}</button>)}
      </div>
      <div data-playground-switcher role="group" aria-label="工作区宽度">{[false, true].map((value) => <button key={String(value)} type="button" aria-pressed={narrow === value} onClick={() => setNarrow(value)}>{value ? '窄栏' : '展开'}</button>)}</div>
    </div>
    <div data-playground-switcher role="tablist" aria-label="工作区形态样张">
      {VIEWS.find((item) => item.id === view)!.scenes.map((label) => <button key={label} type="button" role="tab" aria-selected={scene === label} onClick={() => setScene(label)}>{label}</button>)}
    </div>
    <div className="h-[clamp(440px,calc(100vh-260px),620px)] min-w-0 overflow-hidden rounded-[var(--radius-card)] border shadow-[var(--shadow-sm)]" style={{ borderColor: 'var(--border-color)' }}>
      <WorkspaceDock key={`${view}-${scene}-${narrow ? 'narrow' : 'wide'}`} initialView={view} initialScene={scene} showChat compact={narrow} />
    </div>
  </div>
}
