import { app, BrowserWindow, shell, Tray, Menu, globalShortcut, nativeImage, powerMonitor, protocol } from 'electron'
import { bindAppIconTargets, syncAppIcon } from './services/app-icon-service'
import { bindWakeShortcutHandler, syncGlobalWakeShortcut } from './services/global-shortcut-service'
import { autoUpdater } from 'electron-updater'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
import { config } from 'dotenv'
import { ToolRegistry } from './tools/registry'
import { builtinTools } from './tools/builtins/index'
import { createLogger, hashForLog } from './utils/logger'
import { mark, setLLMTraceSink } from './utils/tracer'
import { setAssetUsageResolver, setAssetUsageSink } from './utils/asset-usage'
import { closeDatabase, getDatabase, persist } from './storage/database'
import { pruneEmptyDraftSessions } from './storage/session-store'
import { startDiagnosticHistory, stopDiagnosticHistory } from './debug/diagnostic-history-service'
import { startProactiveEvidence, stopProactiveEvidence, registerProactiveGreetingWindow } from './companion/adapters/proactive-evidence'
import { recoverPendingBackupMedia } from './storage/backup-recovery'
import { startMemoryIndexSync } from './memory/index-sync'
import { llmDebugStore } from './storage/llm-debug-store'
import { assetUsageStore } from './storage/asset-usage-store'
import { createModelContextAssetResolver } from './debug/model-context-assets'
import { registerSecureIpcHandler, registerTrustedIpcWindow } from './ipc/ipc-security'
import { getStagedHtmlPreview } from './ipc/browser'
import { registerAllIPC } from './ipc/index'
import { initializeAgentHost, registerAgentHostTools, syncAgentHostSkills } from './agent-host/host'
import { mcpManager } from './mcp/client'
import { syncMcpToolsToRegistry } from './mcp/bridge'
import { parseStoredMcpConfigs } from './mcp/config-security'
import { getLoadedSkills, initSkillSystem } from './skills/registry'
import { runtime } from './agent/runtime'
import { startLifeTicker, stopLifeTicker } from './agent/companion-life-ticker'
import { recoverCompanionFollowups } from './companion/application/companion-followups'
import * as settings from './storage/settings-store'
import { initScheduler, shutdownScheduler } from './scheduler/index'
import { registerHostPresenceIdleReader } from './companion/life/host-presence'
import { normalizeDevServerUrl } from './utils/dev-server-url'
import { startExternalEvalController } from './debug/external-controller'

const log = createLogger('Main')
mark('imports_done')

const __dirname = path.dirname(fileURLToPath(import.meta.url))

process.env.APP_ROOT = path.join(__dirname, '..')

config({ path: path.join(process.env.APP_ROOT, '.env') })

export const MAIN_DIST = path.join(process.env.APP_ROOT, 'dist-electron')
export const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')
export const VITE_DEV_SERVER_URL = normalizeDevServerUrl(process.env.VITE_DEV_SERVER_URL)

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, 'public')
  : RENDERER_DIST

if (VITE_DEV_SERVER_URL) {
  // 仅开发模式启用 CDP，且明确绑定本机，避免把带有 preload/调试能力的窗口暴露到局域网。
  app.commandLine.appendSwitch('remote-debugging-address', '127.0.0.1')
  app.commandLine.appendSwitch('remote-debugging-port', '9222')
  log.info('Remote debugging enabled on localhost:9222')
}

const isExternalEvalHeadlessMode =
  process.env.MY_AGENT_EVAL_CONTROLLER === '1' && process.env.MY_AGENT_EVAL_HEADLESS === '1'

// 背景：用户桌面可能已打开正常的 My Agent 单实例窗口；外部评测需要无窗口并行拉起独立本机 Controller。
// 设计意图：仅在显式开启 MY_AGENT_EVAL_CONTROLLER=1 且 MY_AGENT_EVAL_HEADLESS=1 时跳过单实例锁。
// 关键约束：普通桌面模式仍强制单实例锁，避免多窗口并发写库与快捷键冲突。
if (!isExternalEvalHeadlessMode && !app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}

let win: BrowserWindow | null = null
let tray: Tray | null = null
let windowReady = false
const preload = path.join(__dirname, 'index.cjs')
const indexHtml = path.join(RENDERER_DIST, 'index.html')
const STARTUP_BACKGROUND_COLOR = '#f7f6f2'

// 背景：本地 HTML 预览此前依赖 iframe srcDoc，被迫继承宿主 index.html 的严格 script-src 'self' CSP，导致图表与交互脚本黑屏。
// 设计意图：在 app.whenReady() 前注册独立标准安全协议 myagent-preview，由隔离响应头承载内联与 CDN 脚本权限，不放松主窗口 CSP。
// 关键约束：iframe 渲染层仍强制保持 sandbox="allow-scripts"（无 allow-same-origin），绝不授予预加载或宿主 DOM 访问权。
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'myagent-preview',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
    },
  },
])

async function createWindow() {
  windowReady = false
  win = new BrowserWindow({
    title: 'My Agent',
    width: 1200,
    height: 800,
    icon: path.join(process.env.VITE_PUBLIC, 'favicon.ico'),
    autoHideMenuBar: true,
    // 首帧完成前隐藏窗口，避免 Chromium/Electron 默认白底闪现。
    show: false,
    backgroundColor: STARTUP_BACKGROUND_COLOR,
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      // 显式固定 Renderer 沙箱，避免 Electron 默认值变化导致 preload 边界回退。
      sandbox: true,
      // 允许受控右侧工作区浏览器使用隔离 <webview> 容器（由 will-attach-webview 剥离 preload 并限定 partition）。
      webviewTag: true,
    },
  })

  const currentWindow = win
  registerTrustedIpcWindow(currentWindow, VITE_DEV_SERVER_URL ?? pathToFileURL(indexHtml).href)
  registerProactiveGreetingWindow(currentWindow)
  bindAppIconTargets({
    getWindow: () => win,
    getTray: () => tray,
    fallbackIconPath: path.join(process.env.VITE_PUBLIC, 'favicon.ico'),
  })
  void syncAppIcon()
  // 模型草稿可取消退出；恢复托盘关闭语义并显示已有留页提示，不能强制放行卸载。
  // 后台停止必须等 will-quit，before-quit 并不表示应用最终会退出。
  currentWindow.webContents.on('will-prevent-unload', () => {
    isQuitting = false
    showWindow()
  })
  currentWindow.once('ready-to-show', () => {
    if (currentWindow.isDestroyed() || win !== currentWindow) return
    windowReady = true
    currentWindow.show()
    mark('window_shown')
    if (VITE_DEV_SERVER_URL) currentWindow.webContents.openDevTools()
  })

  if (VITE_DEV_SERVER_URL) {
    void win.loadURL(VITE_DEV_SERVER_URL).catch(err => log.warn('Window loadURL failed', { error: String(err) }))
  } else {
    void win.loadFile(indexHtml).catch(err => log.warn('Window loadFile failed', { error: String(err) }))
  }

  currentWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    webPreferences.webSecurity = true

    let allowedSrc = false
    try {
      const parsed = new URL(params.src || '')
      allowedSrc = parsed.protocol === 'http:' || parsed.protocol === 'https:'
    } catch {
      allowedSrc = false
    }
    if (params.partition !== 'persist:workspace-browser' || !allowedSrc) {
      event.preventDefault()
      log.warn('Blocked unauthorized webview attach', { urlHash: hashForLog(params.src || '') })
    }
  })

  // 只允许当前应用页面继续导航；否则恶意 Markdown/外部内容若触发同窗导航，
  // 新页面可能继承 preload，从而获得全部 IPC 能力。外链统一交给系统浏览器。
  win.webContents.on('will-navigate', (event, url) => {
    const allowedOrigin = VITE_DEV_SERVER_URL ? new URL(VITE_DEV_SERVER_URL).origin : null
    const sameDevOrigin = allowedOrigin ? (() => {
      try { return new URL(url).origin === allowedOrigin } catch { return false }
    })() : false
    if (!sameDevOrigin) {
      event.preventDefault()
      log.warn('Blocked renderer navigation', { urlHash: hashForLog(url) })
    }
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const externalUrl = new URL(url)
      if (externalUrl.protocol === 'https:' && !externalUrl.username && !externalUrl.password) {
        void shell.openExternal(externalUrl.toString())
      }
    } catch {
      log.warn('Blocked malformed external URL', { urlHash: hashForLog(url) })
    }
    return { action: 'deny' }
  })
}

// ── 工具注册 ──

initializeAgentHost()

const toolRegistry = new ToolRegistry()
for (const tool of builtinTools) {
  toolRegistry.register(tool)
  log.info(`Tool registered: ${tool.name}`)
}
registerAgentHostTools(toolRegistry)
mark('tools_ready')

// 注入 registry 给 delegate_task 工具（子 Agent 需要访问父注册表）
const delegateTool = toolRegistry.get('delegate_task')
if (delegateTool) {
  (delegateTool as unknown as Record<string, unknown>)._registry = toolRegistry
}

// ── IPC 注册 ──

// Debug 正文持久化挂到现有 tracer Span；不另建 LLM 调用生命周期。
setLLMTraceSink(llmDebugStore)
setAssetUsageSink(assetUsageStore)
setAssetUsageResolver(createModelContextAssetResolver(toolRegistry))
registerAllIPC(toolRegistry)

// ── 启动时恢复 MCP 连接 ──

async function restoreMcpConnections() {
  try {
    const json = await settings.getSetting('mcpServers')
    const configs = parseStoredMcpConfigs(json)
    for (const config of configs) {
      if (!config.enabled) continue
      try {
        await mcpManager.connect(config)
        syncMcpToolsToRegistry(toolRegistry, config.id)
        log.info('MCP server restored', { nameHash: hashForLog(config.name), nameLength: config.name.length })
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err)
        log.warn('Failed to restore MCP server', { nameHash: hashForLog(config.name), nameLength: config.name.length, errorType: err instanceof Error ? err.name : 'unknown', errorLength: errorMessage.length })
      }
    }
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err)
    log.warn('Failed to restore MCP connections', { errorType: err instanceof Error ? err.name : 'unknown', errorLength: errorMessage.length })
  }
}

// ── System Tray ──

function createTrayIcon(): ReturnType<typeof nativeImage.createFromBuffer> {
  const size = 16
  const canvas = Buffer.alloc(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const x = i % size, y = Math.floor(i / size)
    const inset = x >= 2 && x < 14 && y >= 2 && y < 14
    canvas[i * 4] = inset ? 0x06 : 0x00     // R
    canvas[i * 4 + 1] = inset ? 0xb6 : 0x00 // G
    canvas[i * 4 + 2] = inset ? 0xd4 : 0x00 // B
    canvas[i * 4 + 3] = inset ? 0xff : 0x00  // A
  }
  return nativeImage.createFromBuffer(canvas, { width: size, height: size })
}

function createTray() {
  tray = new Tray(createTrayIcon())
  tray.setToolTip('My Agent')

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '显示窗口',
      click: () => showWindow(),
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        isQuitting = true
        app.quit()
      },
    },
  ])
  tray.setContextMenu(contextMenu)
  tray.on('double-click', () => showWindow())
  void syncAppIcon()
}

function showWindow() {
  if (!win || win.isDestroyed()) {
    void createWindow().catch(err => log.warn('Recreate window failed', { error: String(err) }))
    return
  }
  if (!windowReady) return
  if (!win.isVisible()) win.show()
  if (win.isMinimized()) win.restore()
  win.focus()
}

let isQuitting = false
let memoryIndexSync: ReturnType<typeof startMemoryIndexSync> | undefined

// ── Auto Update ──

function setupAutoUpdater() {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('update-available', (info) => {
    log.info('Update available', { version: info.version })
    win?.webContents.send('updater:available', { version: info.version, releaseNotes: info.releaseNotes })
  })

  autoUpdater.on('update-not-available', () => {
    log.debug('No update available')
  })

  autoUpdater.on('download-progress', (progress) => {
    win?.webContents.send('updater:progress', { percent: Math.round(progress.percent) })
  })

  autoUpdater.on('update-downloaded', (info) => {
    log.info('Update downloaded', { version: info.version })
    win?.webContents.send('updater:downloaded', { version: info.version })
  })

  autoUpdater.on('error', (err) => {
    log.warn('Auto-update error', { error: err.message })
  })

  registerSecureIpcHandler('updater:check', async () => {
    try {
      const result = await autoUpdater.checkForUpdates()
      return { available: !!result?.updateInfo, version: result?.updateInfo?.version }
    } catch {
      return { available: false }
    }
  })

  registerSecureIpcHandler('updater:download', async () => {
    await autoUpdater.downloadUpdate()
  })

  registerSecureIpcHandler('updater:install', () => {
    isQuitting = true
    autoUpdater.quitAndInstall()
  })
}

// ── App 生命周期 ──

app.whenReady().then(async () => {
  // 受控隔离协议仅回放主进程暂存的本地 HTML 预览；独立 CSP 允许脚本/样式/图表 CDN，绝不继承或放宽主窗口 CSP。
  protocol.handle('myagent-preview', (request) => {
    try {
      const parsed = new URL(request.url)
      if (parsed.hostname !== 'html') {
        return new Response('Not Found', { status: 404 })
      }
      const token = parsed.pathname.replace(/^\/+/, '')
      const html = getStagedHtmlPreview(token)
      if (html == null) {
        return new Response('Preview expired or not found', { status: 404 })
      }
      return new Response(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy':
            "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https: http: data: blob:; style-src 'unsafe-inline' https: http: data: blob:; img-src https: http: data: blob:; font-src https: http: data: blob:; media-src https: http: data: blob:; connect-src https: http:; frame-src 'none'; object-src 'none'; base-uri 'none';",
        },
      })
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
  })

  // 限制工作区内置 <webview> 只能访问 HTTP(S)，新开窗口统一留在当前 webview 内，禁止拉起任意外部协议。
  // 背景：Electron <webview> 必须配合渲染侧 allowpopups 才会把 target="_blank" / window.open 交给 setWindowOpenHandler；
  // 设计意图：此处固定返回 deny 禁止真正弹窗，只把合法 HTTP(S) 链接在当前 webview 原地打开；
  // 关键约束：绝不可返回 allow，也不可放行非 http/https 协议。
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() !== 'webview') return
    contents.on('will-navigate', (navEvent, navUrl) => {
      try {
        const parsed = new URL(navUrl)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          navEvent.preventDefault()
        }
      } catch {
        navEvent.preventDefault()
      }
    })
    contents.setWindowOpenHandler(({ url }) => {
      try {
        const parsed = new URL(url)
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          void contents.loadURL(parsed.toString()).catch(() => {})
        }
      } catch { /* ignore */ }
      return { action: 'deny' }
    })
  })
  const database = await getDatabase()
  startDiagnosticHistory(database, persist)
  if (isExternalEvalHeadlessMode) {
    initSkillSystem(toolRegistry).then(() => {
      syncAgentHostSkills(getLoadedSkills())
    }).catch(err => log.warn('Skill init failed', { error: String(err) }))
    try {
      const { loadRules } = await import('./sandbox/permission-engine')
      const rulesJson = await settings.getSetting('permissionRules')
      loadRules(rulesJson || '[]')
    } catch (err) {
      log.warn('Permission rules load failed', { error: String(err) })
    }
    startExternalEvalController()
    log.info('External eval headless controller ready')
    return
  }
  startExternalEvalController()
  registerHostPresenceIdleReader(() => powerMonitor.getSystemIdleTime())
  startProactiveEvidence(database, persist)
  try { recoverPendingBackupMedia(database, app.getPath('userData')) }
  catch { log.warn('Backup media startup reconciliation deferred') }
  try { await pruneEmptyDraftSessions() }
  catch (err) { log.warn('Failed to prune empty draft sessions', { errorType: err instanceof Error ? err.name : 'unknown' }) }
  memoryIndexSync = startMemoryIndexSync()
  await createWindow()
  createTray()
  setupAutoUpdater()

  bindWakeShortcutHandler(() => showWindow())
  void syncGlobalWakeShortcut()

  win!.on('close', (e) => {
    if (!isQuitting) {
      let closeToTray = true
      try {
        closeToTray = settings.getAllSettingsReadOnly().closeToTray !== 'false'
      } catch {
        closeToTray = true
      }
      if (closeToTray) {
        e.preventDefault()
        win?.hide()
      } else {
        isQuitting = true
      }
    }
  })

  initSkillSystem(toolRegistry).then(() => {
    syncAgentHostSkills(getLoadedSkills())
  }).catch(err => log.warn('Skill init failed', { error: String(err) }))
  restoreMcpConnections()
    .then(() => mark('mcp_ready'))
    .catch(err => log.warn('MCP restore failed', { error: String(err) }))
  initScheduler().catch(err => log.warn('Scheduler init failed', { error: String(err) }))

  // 加载持久审批记录（sandbox approval-store）
  const { loadPersistentApprovals } = await import('./sandbox/approval-store')
  loadPersistentApprovals().catch(err => log.warn('Persistent approvals load failed', { error: String(err) }))

  // 自定义权限规则 → permission-engine 第一层（settings.permissionRules JSON）
  try {
    const { loadRules } = await import('./sandbox/permission-engine')
    const rulesJson = await settings.getSetting('permissionRules')
    loadRules(rulesJson || '[]')
  } catch (err) {
    log.warn('Permission rules load failed', { error: String(err) })
  }

  // M11：恢复上次崩溃中断的后台任务（从 SQLite background_tasks 表重载 pending 状态）
  const { taskQueue } = await import('./services/task-queue')
  taskQueue.recoverPendingTasks().catch(err => log.warn('Task recovery failed', { error: String(err) }))
  void recoverCompanionFollowups()

  // W2：活跃主角生活世界 tick（非活跃不推进）
  startLifeTicker()

  if (!VITE_DEV_SERVER_URL) {
    setTimeout(() => { void autoUpdater.checkForUpdates().catch(() => {}) }, 3000)
  }
}).catch(err => {
  log.error('App bootstrap failed', { error: String(err) })
})

app.on('before-quit', () => {
  isQuitting = true
})

let quitCleanupStarted = false
app.on('will-quit', (event) => {
  if (quitCleanupStarted) return
  quitCleanupStarted = true
  // 背景：Electron 不会 await 异步 will-quit 回调，直接 async 会导致 runtime.shutdown()/closeDatabase() 未跑完就被杀进程。
  // 设计意图：首次触发时 event.preventDefault()，同步排空证据队列与调度器后异步收尾再调用 app.quit()。
  event.preventDefault()
  stopDiagnosticHistory()
  stopProactiveEvidence()
  memoryIndexSync?.stop()
  globalShortcut.unregisterAll()
  shutdownScheduler()
  stopLifeTicker()
  void (async () => {
    try {
      await runtime.shutdown()
      await mcpManager.disconnectAll().catch(() => {})
    } finally {
      closeDatabase()
      app.quit()
    }
  })()
})

app.on('window-all-closed', () => {
  // 有 Tray 时不退出，只在 macOS 以外 + 真正退出时 quit
  if (process.platform !== 'darwin' && isQuitting) app.quit()
})

app.on('second-instance', () => {
  showWindow()
})

app.on('activate', () => {
  showWindow()
})
