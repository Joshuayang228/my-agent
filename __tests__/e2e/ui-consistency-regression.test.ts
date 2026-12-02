import { test, expect, type Page } from '@playwright/test'

interface StubOptions {
  settingsDelayMs?: number
  modelConnections?: string
  modelRoutes?: string
  llmEffectiveModel?: string
}

async function installConsistencyStub(page: Page, options: StubOptions = {}) {
  await page.addInitScript((opts) => {
    const noopCleanup = () => {}
    let connections = opts.modelConnections ?? JSON.stringify([
      {
        id: 'conn-ds',
        name: 'DeepSeek 连接',
        source: 'official',
        presetId: 'deepseek',
        provider: 'openai',
        baseUrl: 'https://api.deepseek.com',
        hasApiKey: true,
        enabled: true,
        models: [
          { id: 'deepseek-flash', enabled: true },
          { id: 'deepseek-v4-pro', enabled: true },
          { id: 'deepseek-img', enabled: true },
        ],
      },
    ])
    let routes = opts.modelRoutes ?? JSON.stringify([
      { purpose: 'primary', connectionId: 'conn-ds', model: 'deepseek-flash', enabled: true },
      { purpose: 'auxiliary', connectionId: 'conn-ds', model: 'deepseek-v4-pro', enabled: true },
      { purpose: 'image', connectionId: 'conn-ds', model: 'deepseek-img', enabled: true },
    ])
    const savedCalls: Array<{ connections: string; routes: string }> = []
    ;(window as unknown as { __uiConsistencyCalls: typeof savedCalls }).__uiConsistencyCalls = savedCalls

    const resolveEffectiveModel = () => {
      try {
        const parsed = JSON.parse(routes) as Array<{ purpose?: string; model?: string; enabled?: boolean }>
        const first = parsed.find((item) => item.purpose === 'primary' && item.enabled && item.model?.trim())
        return first?.model?.trim() ?? opts.llmEffectiveModel ?? ''
      } catch {
        return opts.llmEffectiveModel ?? ''
      }
    }

    ;(window as unknown as { electronAPI: Record<string, unknown> }).electronAPI = {
      session: {
        list: async () => [],
        get: async () => null,
        create: async () => ({ id: 'e2e-session' }),
        delete: async () => ({ success: true }),
        rename: async () => ({ success: true }),
        onFileChange: () => noopCleanup,
        listFileChanges: async () => [],
        getFileChangeDiff: async () => ({ diff: '' }),
        clearFileChanges: async () => ({ success: true }),
      },
      settings: {
        get: async () => {
          if (opts.settingsDelayMs) {
            await new Promise((r) => setTimeout(r, opts.settingsDelayMs))
          }
          return {
            llmApiKeyConfigured: 'true',
            llmConnectionReady: 'true',
            llmEffectiveModel: resolveEffectiveModel(),
            modelConnections: connections,
            modelRoutes: routes,
            executionMode: 'confirm-all',
            pinnedSessions: '[]',
          }
        },
        set: async () => ({ success: true }),
        saveModelConfiguration: async (payload: { connections: string; routes: string }) => {
          savedCalls.push(payload)
          connections = payload.connections
          routes = payload.routes
          return { success: true }
        },
      },
      companion: {
        getActive: async () => ({ id: 'luffy', name: '路飞', description: '自由的伙伴' }),
        listProtagonists: async () => [],
        getRoster: async () => ({ cast: [] }),
        getContacts: async () => ({ roleId: 'luffy', people: [], relations: [], experiences: [] }),
        getAssets: async () => ({ roleId: 'luffy', items: [] }),
        getMoments: async () => ({ roleId: 'luffy', items: [] }),
        getTodayTimeline: async () => ({ roleId: 'luffy', theme: '', currentSlotIndex: 0, slots: [] }),
        onTimelineUpdated: () => noopCleanup,
        catchupStatus: async () => ({ roleId: 'luffy', presence: '' }),
      },
      project: {
        get: async () => ({ path: 'C:\\e2e-project', name: '测试项目' }),
        list: async () => [{ path: 'C:\\e2e-project', name: '测试项目' }],
        listFiles: async () => ([
          { name: 'README.md', path: 'C:\\e2e-project\\README.md', isDir: false },
        ]),
        readFile: async (filePath: string) => ({
          kind: 'text',
          content: '# 实施计划\n\n第一段测试正文。',
          languageHint: filePath.endsWith('.md') ? 'markdown' : 'text',
          size: 32,
        }),
        openExternal: async () => ({ ok: true }),
      },
      tasks: { sync: async () => ({ active: [], pendingNotify: [] }), onEvent: () => noopCleanup },
      chat: { onEvent: () => noopCleanup, onConfirmRequest: () => noopCleanup, confirmResponse: () => {} },
      debug: {
        companionEvidenceScope: async () => ({ roles: [{ id: 'luffy', name: '路飞' }], activeRoleId: 'luffy' }),
        modelContextAssets: async () => [],
        assetUsageQuery: async () => ({ records: [], total: 0 }),
        systemInfo: async () => null,
        tools: async () => [],
        traces: async () => ({ spans: [], callerStats: {} }),
        llmLogs: async () => ({ records: [], total: 0 }),
      },
      mcp: {
        status: async () => [],
        listTools: async () => [],
        onStatusChanged: () => noopCleanup,
        cancelLogin: async () => {},
      },
    }
  }, options)
}

test('模型切换弹层对齐主对话路由、Portal 子菜单视口内展开且齿轮直达设置非空并保持卡片间距', async ({ page }) => {
  await page.setViewportSize({ width: 1096, height: 704 })
  await installConsistencyStub(page, { settingsDelayMs: 40 })
  await page.goto('/')

  const modelButton = page.getByTestId('chat-current-model')
  await expect(modelButton).toHaveText('deepseek-flash')
  await modelButton.click()

  const menu = page.getByRole('menu', { name: '主对话模型' })
  await expect(menu).toBeVisible()
  await expect(menu.getByText('deepseek-flash', { exact: true })).toBeVisible()
  await expect(menu.getByText('deepseek-v4-pro', { exact: true })).toHaveCount(0)
  await expect(menu.getByText('deepseek-img', { exact: true })).toHaveCount(0)
  await expect(menu.getByText('管理模型设置…', { exact: true })).toHaveCount(0)

  const otherTrigger = menu.getByTestId('chat-other-models-trigger')
  await otherTrigger.hover()
  const submenu = page.getByTestId('chat-other-models-submenu')
  await expect(submenu).toBeVisible()
  await expect(submenu.getByText('deepseek-v4-pro', { exact: true })).toBeVisible()
  await expect(submenu.getByText('deepseek-img', { exact: true })).toHaveCount(0)

  const submenuBox = (await submenu.boundingBox())!
  expect(submenuBox.x).toBeGreaterThanOrEqual(0)
  expect(submenuBox.y).toBeGreaterThanOrEqual(0)
  expect(submenuBox.x + submenuBox.width).toBeLessThanOrEqual(1096)
  expect(submenuBox.y + submenuBox.height).toBeLessThanOrEqual(704)

  await menu.getByTestId('chat-model-settings-btn').click()
  const settingsPanel = page.getByTestId('settings-panel')
  await expect(settingsPanel).toBeVisible()

  const routing = settingsPanel.getByTestId('settings-model-routing')
  await expect(routing).toContainText('DeepSeek 连接', { timeout: 10_000 })
  await expect(settingsPanel.getByText('还没有连接入口', { exact: true })).toHaveCount(0)

  const routingBox = (await routing.boundingBox())!
  const advancedBox = (await settingsPanel.getByTestId('settings-model-advanced').boundingBox())!
  expect(advancedBox.y - (routingBox.y + routingBox.height)).toBeGreaterThanOrEqual(12)
})

test('窄视口二级子菜单自动向左翻转不越界，选用其他可用模型会置顶为主对话', async ({ page }) => {
  await page.setViewportSize({ width: 680, height: 704 })
  await installConsistencyStub(page, { settingsDelayMs: 20 })
  await page.goto('/')

  await page.getByTestId('chat-current-model').click()
  const otherTrigger = page.getByTestId('chat-other-models-trigger')
  await otherTrigger.hover()

  const submenu = page.getByTestId('chat-other-models-submenu')
  await expect(submenu).toBeVisible()

  const triggerBox = (await otherTrigger.boundingBox())!
  const submenuBox = (await submenu.boundingBox())!
  expect(submenuBox.x + submenuBox.width).toBeLessThanOrEqual(triggerBox.x + 2)
  expect(submenuBox.x).toBeGreaterThanOrEqual(0)
  expect(submenuBox.x + submenuBox.width).toBeLessThanOrEqual(680)

  await submenu.getByText('deepseek-v4-pro', { exact: true }).click()
  await expect(page.getByTestId('chat-current-model')).toHaveText('deepseek-v4-pro')

  const calls = await page.evaluate(
    () => (window as unknown as { __uiConsistencyCalls: Array<{ routes: string }> }).__uiConsistencyCalls,
  )
  expect(calls.length).toBeGreaterThanOrEqual(1)
  const latestRoutes = JSON.parse(calls.at(-1)!.routes) as Array<{ purpose: string; model: string }>
  const primaryModels = latestRoutes.filter((r) => r.purpose === 'primary').map((r) => r.model)
  expect(primaryModels).toEqual(['deepseek-v4-pro', 'deepseek-flash'])
})

test('右坞 Markdown 预览进入批注模式且 0 条批注时不渲染空底部悬浮胶囊', async ({ page }) => {
  await page.setViewportSize({ width: 1096, height: 704 })
  await installConsistencyStub(page)
  await page.goto('/')

  await page.getByRole('button', { name: '打开工作区', exact: true }).click()
  const tree = page.getByTestId('workspace-file-tree')
  await expect(tree).toBeVisible()
  await tree.getByText('README.md', { exact: true }).click()

  const preview = page.getByTestId('workspace-file-preview')
  await expect(preview).toBeVisible()

  const toggle = preview.getByTestId('workspace-annotate-toggle')
  await expect(toggle).toBeVisible()
  await toggle.click()

  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect(preview.getByTestId('workspace-annotation-queue')).toHaveCount(0)
})
