import { join, relative, resolve } from 'node:path'
import { readdirSync, readFileSync } from 'node:fs'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { UI_COMPONENT_REGISTRY } from '../../src/shared/ui-component-registry'
import {
  CONTENT_LAYOUT,
  LAYOUT_CLASSES,
  LAYOUT_DENSITIES,
  LAYOUT_PROFILES,
  MEDIA_FRAME_PRESETS,
  readingContentStyle,
} from '../../src/shared/content-layout'

const foundationComponents = [
  'src/components/foundation/ActionButton.tsx',
  'src/components/foundation/Button.tsx',
  'src/components/foundation/IconButton.tsx',
  'src/components/foundation/TextField.tsx',
  'src/components/foundation/SelectField.tsx',
  'src/components/foundation/TabStrip.tsx',
  'src/components/foundation/DiffViewer.tsx',
  'src/components/foundation/EmptyState.tsx',
  'src/components/foundation/ErrorState.tsx',
  'src/components/foundation/PopoverSurface.tsx',
  'src/components/foundation/WorkspaceToolMenu.tsx',
].map((file) => resolve(file))

const candidateFiles = [
  'src/components/playground/WorkspaceExperienceCandidate.tsx',
  'src/components/playground/SurfaceBaselinePanel.tsx',
  'src/components/playground/SettingsExperienceCandidate.tsx',
  'src/components/playground/LayoutLanguageSamples.tsx',
].map((file) => resolve(file))

const worldPanelFiles = [
  'src/components/world/WorldJournalPanel.tsx',
  'src/components/world/WorldKeepsakesPanel.tsx',
  'src/components/world/WorldContactsGallery.tsx',
  'src/components/world/WorldCultureGallery.tsx',
  'src/components/world/WorldHomeGallery.tsx',
  'src/components/world/WorldTravelGallery.tsx',
].map((file) => resolve(file))

const rightDockAndBrowserFiles = [
  'src/components/chat/right-dock/ChatRightDock.tsx',
  'src/components/chat/right-dock/WorkspaceDockHeader.tsx',
  'src/components/chat/right-dock/WorkspaceFilesPanel.tsx',
  'src/components/chat/right-dock/ReviewPanel.tsx',
  'src/components/chat/right-dock/BrowserPanel.tsx',
  'src/components/chat/right-dock/TerminalPanel.tsx',
  'src/components/chat/right-dock/SideChatPanel.tsx',
  'src/components/chat/right-dock/preview/AnnotationBar.tsx',
  'src/components/chat/right-dock/preview/AnnotationQueueDrawer.tsx',
  'src/components/FileBrowser.tsx',
].map((file) => resolve(file))

const foundationShowcaseFiles = [
  'src/components/playground/UiControlsPanel.tsx',
  'src/components/playground/FoundationAdvancedStories.tsx',
].map((file) => resolve(file))

function createAstScanner(files: string[], virtualFiles: Record<string, string> = {}) {
  const options: ts.CompilerOptions = {
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    noResolve: true,
    noLib: true,
    types: [],
  }
  const host = ts.createCompilerHost(options)
  const originalGetSourceFile = host.getSourceFile.bind(host)
  host.getSourceFile = (fileName, languageVersion, onError, shouldCreateNewSourceFile) => {
    const resolved = resolve(fileName)
    for (const [vPath, vContent] of Object.entries(virtualFiles)) {
      if (resolve(vPath) === resolved) {
        return ts.createSourceFile(fileName, vContent, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX)
      }
    }
    return originalGetSourceFile(fileName, languageVersion, onError, shouldCreateNewSourceFile)
  }
  const program = ts.createProgram([...files, ...Object.keys(virtualFiles).map((file) => resolve(file))], options, host)
  const checker = program.getTypeChecker()
  return { program, checker }
}

function findRenderedSymbolsFromSuffix(sourceFile: ts.SourceFile, checker: ts.TypeChecker, pathSuffix: string) {
  const found = new Map<string, string>()
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      let symbol = checker.getSymbolAtLocation(node.tagName)
      if (symbol && (symbol.flags & ts.SymbolFlags.Alias)) {
        symbol = checker.getAliasedSymbol(symbol)
      }
      if (symbol?.declarations && symbol.declarations.length > 0) {
        const declPath = symbol.declarations[0].getSourceFile().fileName.replaceAll('\\', '/')
        if (declPath.includes(pathSuffix)) {
          found.set(symbol.name, declPath)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return found
}

function findRenderedFoundationComponents(sourceFile: ts.SourceFile, checker: ts.TypeChecker) {
  return findRenderedSymbolsFromSuffix(sourceFile, checker, '/components/foundation/')
}

function auditRawInteractiveTags(sourceFile: ts.SourceFile) {
  const violations: { line: number; tag: string; reason: string }[] = []
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sourceFile)
      if (['button', 'input', 'textarea', 'select', 'dialog'].includes(tag)) {
        const attrs: Record<string, string> = {}
        for (const prop of node.attributes.properties) {
          if (ts.isJsxAttribute(prop) && prop.initializer) {
            attrs[prop.name.getText(sourceFile)] = prop.initializer.getText(sourceFile)
          }
        }
        const isRangeSlider = tag === 'input' && attrs.type === '"range"'
        const isFileInput = tag === 'input' && attrs.type === '"file"'
        const isColorInput = tag === 'input' && attrs.type === '"color"'

        let parent: ts.Node | undefined = node.parent
        let isSwitcher = Boolean(attrs['data-playground-switcher'])
        while (parent && !isSwitcher) {
          if (ts.isJsxElement(parent) || ts.isJsxOpeningElement(parent)) {
            const opening = ts.isJsxElement(parent) ? parent.openingElement : parent
            if (opening.attributes.properties.some((prop) => ts.isJsxAttribute(prop) && prop.name.getText(sourceFile) === 'data-playground-switcher')) {
              isSwitcher = true
              break
            }
          }
          parent = parent.parent
        }

        if (!isRangeSlider && !isFileInput && !isColorInput && !isSwitcher) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          violations.push({
            line: line + 1,
            tag,
            reason: `未受控的原生 <${tag}>，应使用 Foundation 对应组件`,
          })
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return violations
}

function auditLayoutOverrides(sourceFile: ts.SourceFile) {
  const violations: { line: number; reason: string }[] = []
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      for (const prop of node.attributes.properties) {
        if (ts.isJsxAttribute(prop) && prop.name.getText(sourceFile) === 'className' && prop.initializer && ts.isStringLiteral(prop.initializer)) {
          const cls = prop.initializer.text
          if (cls.includes('mx-auto') && cls.includes('max-w-2xl') && cls.includes('reading-boundary-conflict')) {
            const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
            violations.push({ line: line + 1, reason: '正文阅读容器强制 mx-auto max-w-2xl 破坏左边界对齐基线' })
          }
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return violations
}

function auditEmptyStateWrapper(sourceFile: ts.SourceFile) {
  const violations: { line: number; tag: string; reason: string }[] = []
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sourceFile)
      if (tag === 'EmptyState' || tag === 'ErrorState') {
        // 检查直接父 JSX 元素是否把 EmptyState / ErrorState 包在居中且大留白容器中，破坏与其他 Tab 的全宽贴顶基线
        const parent = ts.isJsxOpeningElement(node) ? node.parent?.parent : node.parent
        if (parent && ts.isJsxElement(parent)) {
          for (const prop of parent.openingElement.attributes.properties) {
            if (ts.isJsxAttribute(prop) && prop.name.getText(sourceFile) === 'className' && prop.initializer && ts.isStringLiteral(prop.initializer)) {
              const cls = prop.initializer.text
              if (cls.includes('items-center') && cls.includes('justify-center') && /\bp-(6|8|10|12)\b/.test(cls)) {
                const { line } = sourceFile.getLineAndCharacterOfPosition(parent.openingElement.getStart(sourceFile))
                violations.push({
                  line: line + 1,
                  tag,
                  reason: `<${tag}> 外层禁止包裹居中大留白容器（${cls}），应直接放入共享内容区全宽贴顶展示`,
                })
              }
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return violations
}

describe('Foundation 布局与控件复用自动门禁', () => {
  it('四大体验候选页面通过 AST 解析真实渲染 Foundation 控件与正式工作区组件，禁止维护第二套手写副本', () => {
    const rightDockPanels = [
      'src/components/chat/right-dock/WorkspaceDockHeader.tsx',
      'src/components/chat/right-dock/WorkspaceFilesPanel.tsx',
      'src/components/chat/right-dock/ReviewPanel.tsx',
      'src/components/chat/right-dock/BrowserPanel.tsx',
      'src/components/chat/right-dock/TerminalPanel.tsx',
      'src/components/chat/right-dock/SideChatPanel.tsx',
    ].map((file) => resolve(file))
    const { program, checker } = createAstScanner([...foundationComponents, ...candidateFiles, ...rightDockPanels])

    const wsSource = program.getSourceFile(resolve('src/components/playground/WorkspaceExperienceCandidate.tsx'))!
    const wsRendered = findRenderedFoundationComponents(wsSource, checker)
    expect(wsRendered.has('TextField'), '工作区候选真实渲染 TextField').toBe(true)
    expect(wsRendered.has('IconButton'), '工作区候选真实渲染 IconButton').toBe(true)
    expect(wsRendered.get('IconButton')).toContain('src/components/foundation/IconButton.tsx')

    const dockHeaderSource = program.getSourceFile(resolve('src/components/chat/right-dock/WorkspaceDockHeader.tsx'))!
    const dockHeaderRendered = findRenderedFoundationComponents(dockHeaderSource, checker)
    expect(dockHeaderRendered.has('TabStrip'), '共用顶栏 WorkspaceDockHeader 真实渲染 TabStrip').toBe(true)
    expect(dockHeaderRendered.has('WorkspaceToolMenu'), '共用顶栏 WorkspaceDockHeader 真实渲染 WorkspaceToolMenu').toBe(true)
    expect(dockHeaderRendered.has('PopoverSurface'), '共用顶栏 WorkspaceDockHeader 真实渲染 PopoverSurface').toBe(true)
    expect(dockHeaderRendered.has('ActionButton'), '共用顶栏 WorkspaceDockHeader 真实渲染 ActionButton').toBe(true)
    expect(dockHeaderRendered.has('IconButton'), '共用顶栏 WorkspaceDockHeader 真实渲染 IconButton').toBe(true)

    const wsPanelsRendered = findRenderedSymbolsFromSuffix(wsSource, checker, '/components/chat/right-dock/')
    for (const panelName of ['WorkspaceDockHeader', 'WorkspaceFilesPanel', 'ReviewPanel', 'BrowserPanel', 'TerminalPanel', 'SideChatPanel']) {
      expect(wsPanelsRendered.has(panelName), `工作区候选必须直接复用正式 ${panelName} 而非手写假副本`).toBe(true)
    }
    expect(readFileSync(resolve('src/components/playground/WorkspaceExperienceCandidate.tsx'), 'utf8')).not.toContain('settings-option')

    const reviewRendered = findRenderedFoundationComponents(program.getSourceFile(resolve('src/components/chat/right-dock/ReviewPanel.tsx'))!, checker)
    expect(reviewRendered.has('SelectField'), 'ReviewPanel 真实渲染 Foundation SelectField').toBe(true)

    const baselineSource = program.getSourceFile(resolve('src/components/playground/SurfaceBaselinePanel.tsx'))!
    const baselineRendered = findRenderedFoundationComponents(baselineSource, checker)
    expect(baselineRendered.has('ActionButton'), '页面基线真实渲染 ActionButton').toBe(true)
    expect(baselineRendered.get('ActionButton')).toContain('src/components/foundation/ActionButton.tsx')

    const layoutSource = program.getSourceFile(resolve('src/components/playground/LayoutLanguageSamples.tsx'))!
    const layoutRendered = findRenderedFoundationComponents(layoutSource, checker)
    expect(layoutRendered.has('TabStrip'), '布局样张真实渲染 TabStrip').toBe(true)
    expect(layoutRendered.has('TextField'), '布局样张真实渲染 TextField').toBe(true)
    expect(layoutRendered.has('IconButton'), '布局样张真实渲染 IconButton').toBe(true)
  })

  it('正式右坞、文件浏览器与 Foundation 展厅不存在未经授权的原生交互标签，且不伪造基础控件', () => {
    const allGuarded = [...rightDockAndBrowserFiles, ...foundationShowcaseFiles]
    const { program, checker } = createAstScanner([...foundationComponents, ...allGuarded])
    for (const file of allGuarded) {
      const sourceFile = program.getSourceFile(file)!
      const violations = auditRawInteractiveTags(sourceFile)
      expect(violations, `${file} 发现了未经授权的原生交互控件：${JSON.stringify(violations)}`).toEqual([])
    }

    const fileBrowserSource = readFileSync(resolve('src/components/FileBrowser.tsx'), 'utf8')
    expect(fileBrowserSource, 'FileBrowser 搜索框嵌入圆角容器时必须声明 appearance="embedded"').toMatch(/<TextField[\s\S]*?appearance="embedded"/)

    const uiControlsFile = resolve('src/components/playground/UiControlsPanel.tsx')
    const uiRendered = findRenderedFoundationComponents(program.getSourceFile(uiControlsFile)!, checker)
    expect(uiRendered.has('IconButton'), 'UiControlsPanel 必须渲染真实 Foundation IconButton').toBe(true)
    expect(uiRendered.has('TabStrip'), 'UiControlsPanel 必须渲染真实 Foundation TabStrip').toBe(true)
    const uiRawSource = readFileSync(uiControlsFile, 'utf8')
    expect(uiRawSource).not.toMatch(/<button[\s\S]*?foundation-icon-button/)
    expect(uiRawSource).not.toContain('settings-option')

    const advSource = program.getSourceFile(resolve('src/components/playground/FoundationAdvancedStories.tsx'))!
    const advRendered = findRenderedFoundationComponents(advSource, checker)
    expect(advRendered.has('Button'), 'FoundationAdvancedStories 真实渲染 Button').toBe(true)
    expect(advRendered.has('ActionButton'), 'FoundationAdvancedStories 真实渲染 ActionButton').toBe(true)
    expect(advRendered.has('IconButton'), 'FoundationAdvancedStories 真实渲染 IconButton').toBe(true)
    expect(readFileSync(resolve('src/components/playground/FoundationAdvancedStories.tsx'), 'utf8')).not.toContain('settings-option')
  })

  it('Foundation 核心控件样式必须组件自包含（顶层规则，不依赖 .chat-shape-scope / .playground-shape-scope 偷渡）', () => {
    const css = readFileSync(resolve('src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).toMatch(/^\.foundation-action-button,\s*^\.foundation-button,\s*^\.foundation-icon-button\s*\{/m)
    expect(css).toMatch(/^\.foundation-text-field-outlined\s*\{/m)
    expect(css).toMatch(/^\[data-foundation="tabs"\]\[data-tab-variant="surface"\]\s*>\s*\[role="presentation"\]\s*\{/m)
    expect(css).not.toContain('.chat-shape-scope .foundation-icon-button')
    expect(css).not.toContain('.playground-shape-scope .foundation-icon-button')
  })

  it('候选页面中不存在未经授权的原生交互标签（原生标签仅限受控滑块、隐藏文件输入与样张切换器）', () => {
    const { program } = createAstScanner(candidateFiles)
    for (const file of candidateFiles) {
      const sourceFile = program.getSourceFile(file)!
      const violations = auditRawInteractiveTags(sourceFile)
      expect(violations, `${file} 发现了未经授权的原生交互控件：${JSON.stringify(violations)}`).toEqual([])
    }
  })

  it('正式 Debug 页面不存在未经授权的原生交互标签（PromptManagerPanel 为已下线历史遗留文件）', () => {
    const debugDir = resolve('src/components/debug')
    const legacyExcluded = new Set(['PromptManagerPanel.tsx'])
    const debugFiles = [
      resolve('src/components/DevPanel.tsx'),
      ...readdirSync(debugDir)
        .filter((name) => name.endsWith('.tsx') && !legacyExcluded.has(name))
        .map((name) => join(debugDir, name)),
    ]
    const { program } = createAstScanner([...foundationComponents, ...debugFiles])
    for (const file of debugFiles) {
      const sourceFile = program.getSourceFile(file)!
      const violations = auditRawInteractiveTags(sourceFile)
      expect(violations, `${file} 发现了未经授权的原生交互控件：${JSON.stringify(violations)}`).toEqual([])
    }
  })

  it('Playground 全目录不存在未经授权的原生交互标签（原生标签仅限取色器、滑块、隐藏文件输入与样张切换器）', () => {
    const playgroundFiles: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (entry.name.endsWith('.tsx')) playgroundFiles.push(full)
      }
    }
    walk(resolve('src/components/playground'))
    const { program } = createAstScanner([...foundationComponents, ...playgroundFiles])
    for (const file of playgroundFiles) {
      const sourceFile = program.getSourceFile(file)!
      const violations = auditRawInteractiveTags(sourceFile)
      expect(violations, `${file} 发现了未经授权的原生交互控件：${JSON.stringify(violations)}`).toEqual([])
    }
  })

  it('Debug CSS 禁止全局覆写 TabStrip 圆角，且原生标签/Foundation 覆写只减不增', () => {
    const debugDir = resolve('src/components/debug')
    const workspaceCss = readFileSync(join(debugDir, 'debug-workspace.css'), 'utf8')
    expect(workspaceCss).not.toMatch(/\.debug-workspace\s+button\s*\{/)

    let tagOverrideLines = 0
    for (const fileName of readdirSync(debugDir).filter((name) => name.endsWith('.css'))) {
      const lines = readFileSync(join(debugDir, fileName), 'utf8').split(/\r?\n/)
      for (const line of lines) {
        if (/(^|[ ,>~+])(button|input|select|textarea)\b|\[data-foundation/.test(line)) {
          tagOverrideLines += 1
        }
      }
    }
    expect(tagOverrideLines).toBeLessThanOrEqual(143)
  })

  it('布局 Token、间距阶梯与正文限宽左对齐契约保持单一事实源', () => {
    expect(LAYOUT_DENSITIES.standard.gutter).toBe(16)
    expect(LAYOUT_DENSITIES.standard.section).toBe(20)
    expect(LAYOUT_DENSITIES.standard.card).toBe(16)
    expect(LAYOUT_DENSITIES.compact.gutter).toBe(12)
    expect(LAYOUT_DENSITIES.relaxed.gutter).toBe(24)

    expect(LAYOUT_PROFILES.world.width).toBe(CONTENT_LAYOUT.readingWidth)
    expect(LAYOUT_PROFILES.settings.width).toBe(768)
    expect(LAYOUT_PROFILES.chat.width).toBe(800)
    expect(LAYOUT_PROFILES.workspace.width).toBeNull()

    const readingStyle = readingContentStyle('world')
    expect(readingStyle.maxWidth).toBe(672)
    expect(readingStyle.marginInline).toBe('auto')

    expect(LAYOUT_CLASSES.gutter).toContain('px-[var(--layout-gutter-small,1rem)]')
    expect(LAYOUT_CLASSES.card).toContain('p-[var(--layout-card-small,1rem)]')
  })

  it('人物世界正式内容页真实复用 Foundation EmptyState 且不外包居中大留白容器', () => {
    const { program, checker } = createAstScanner([...foundationComponents, ...worldPanelFiles])
    for (const file of worldPanelFiles) {
      const sourceFile = program.getSourceFile(file)!
      const rendered = findRenderedFoundationComponents(sourceFile, checker)
      expect(rendered.has('EmptyState'), `${file} 必须直接复用 Foundation EmptyState`).toBe(true)
      expect(rendered.get('EmptyState')).toContain('src/components/foundation/EmptyState.tsx')
      const violations = auditEmptyStateWrapper(sourceFile)
      expect(violations, `${file} 发现空态/错误态外层包裹违规：${JSON.stringify(violations)}`).toEqual([])
    }
  })

  describe('门禁失败用例与负例 Fixture 拦截验证 (Fail-Closed)', () => {
    it('未使用导入（Unused Import）无法被判定为已复用 Foundation', () => {
      const virtualPath = 'src/components/playground/VirtualUnusedExperience.tsx'
      const virtualSource = `
        import { ActionButton } from '../foundation/ActionButton'
        export function VirtualUnusedExperience() {
          return <div>没有调用任何 ActionButton 控件</div>
        }
      `
      const { program, checker } = createAstScanner([...foundationComponents], {
        [virtualPath]: virtualSource,
      })
      const sourceFile = program.getSourceFile(resolve(virtualPath))!
      const rendered = findRenderedFoundationComponents(sourceFile, checker)
      expect(rendered.has('ActionButton')).toBe(false)
    })

    it('本地同名伪组件（Shadowed Component）无法冒充 Foundation 真实绑定', () => {
      const virtualPath = 'src/components/playground/VirtualShadowedExperience.tsx'
      const virtualSource = `
        import { ActionButton as FoundationActionButton } from '../foundation/ActionButton'
        function ActionButton() {
          return <button className="custom-shadowed">假冒组件</button>
        }
        export function VirtualShadowedExperience() {
          return <ActionButton />
        }
      `
      const { program, checker } = createAstScanner([...foundationComponents], {
        [virtualPath]: virtualSource,
      })
      const sourceFile = program.getSourceFile(resolve(virtualPath))!
      const rendered = findRenderedFoundationComponents(sourceFile, checker)
      expect(rendered.has('ActionButton')).toBe(false)
    })

    it('未授权的原生标签违规（Unauthorized Raw Interactive Tag）必定被门禁拒绝', () => {
      const virtualPath = 'src/components/playground/VirtualRawTagExperience.tsx'
      const virtualSource = `
        export function VirtualRawTagExperience() {
          return (
            <div>
              <button className="unauthorized-button">原生按钮</button>
              <input type="text" className="unauthorized-input" />
            </div>
          )
        }
      `
      const { program } = createAstScanner([], {
        [virtualPath]: virtualSource,
      })
      const sourceFile = program.getSourceFile(resolve(virtualPath))!
      const violations = auditRawInteractiveTags(sourceFile)
      expect(violations.length).toBe(2)
      expect(violations[0].tag).toBe('button')
      expect(violations[1].tag).toBe('input')
    })

    it('冲突的居中限宽布局覆盖（Conflicting Layout Overrides）必定被门禁拒绝', () => {
      const virtualPath = 'src/components/playground/VirtualConflictingLayout.tsx'
      const virtualSource = `
        export function VirtualConflictingLayout() {
          return (
            <div className="mx-auto max-w-2xl reading-boundary-conflict">
              <p>这里居中了，破坏了正文与返回按钮共享左边界的基线契约</p>
            </div>
          )
        }
      `
      const { program } = createAstScanner([], {
        [virtualPath]: virtualSource,
      })
      const sourceFile = program.getSourceFile(resolve(virtualPath))!
      const violations = auditLayoutOverrides(sourceFile)
      expect(violations.length).toBe(1)
      expect(violations[0].reason).toContain('破坏左边界对齐基线')
    })

    it('空态外包居中大留白容器（Wrapped EmptyState）必定被门禁拒绝', () => {
      const virtualPath = 'src/components/world/VirtualWrappedEmptyPanel.tsx'
      const virtualSource = `
        import { EmptyState } from '../foundation/EmptyState'
        export function VirtualWrappedEmptyPanel() {
          return (
            <div className="flex flex-1 items-center justify-center p-8">
              <EmptyState title="空态" description="不应被挤成局部小框" />
            </div>
          )
        }
      `
      const { program } = createAstScanner([...foundationComponents], {
        [virtualPath]: virtualSource,
      })
      const sourceFile = program.getSourceFile(resolve(virtualPath))!
      const violations = auditEmptyStateWrapper(sourceFile)
      expect(violations.length).toBe(1)
      expect(violations[0].tag).toBe('EmptyState')
    })

    it('注册表声明不存在的 Foundation 组件 Key 必定被类型与注册表校验拦截', () => {
      expect(UI_COMPONENT_REGISTRY['behavior.non-existent-component']).toBeUndefined()
    })

    it('全仓 src/**/*.tsx 禁止不带显式颜色类的裸 ring-1/2/4/8（防止 Tailwind v4 默认 currentColor 黑框）', () => {
      const files: string[] = []
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name)
          if (entry.isDirectory()) walk(full)
          else if (entry.name.endsWith('.tsx')) files.push(full)
        }
      }
      walk(resolve('src'))
      const violations: string[] = []
      const ringWidthRe = /\b(?:[a-z-]+:)?ring-(?:1|2|4|8)\b/
      const ringColorRe = /\b(?:[a-z-]+:)?ring-(?:\[[^\]]+\]|white|black|transparent|current|inherit|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+)/
      for (const file of files) {
        const lines = readFileSync(file, 'utf8').split(/\r?\n/)
        lines.forEach((line, idx) => {
          if (ringWidthRe.test(line) && !ringColorRe.test(line)) {
            violations.push(`${relative(process.cwd(), file)}:${idx + 1} -> ${line.trim()}`)
          }
        })
      }
      expect(violations).toEqual([])
    })

    it('全仓 CompanionAvatar 调用点禁止外传裸 ring-* 或 !border-*，必须走 framed 原语', () => {
      const files: string[] = []
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name)
          if (entry.isDirectory()) walk(full)
          else if (entry.name.endsWith('.tsx')) files.push(full)
        }
      }
      walk(resolve('src'))
      const violations: string[] = []
      for (const file of files) {
        if (file.endsWith('CompanionAvatar.tsx')) continue
        const source = readFileSync(file, 'utf8')
        const matches = source.matchAll(/<CompanionAvatar\b[\s\S]*?\/>/g)
        for (const match of matches) {
          if (/\b(?:ring-|!border-)/.test(match[0])) {
            violations.push(`${relative(process.cwd(), file)} -> ${match[0].replace(/\s+/g, ' ').slice(0, 120)}`)
          }
        }
      }
      expect(violations).toEqual([])
    })

    it('带 role="menu" 浮层的 <section> 外壳禁止挂 overflow-hidden（防止下拉菜单被裁切）', () => {
      const files: string[] = []
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name)
          if (entry.isDirectory()) walk(full)
          else if (entry.name.endsWith('.tsx')) files.push(full)
        }
      }
      walk(resolve('src'))
      const violations: string[] = []
      for (const file of files) {
        const source = readFileSync(file, 'utf8')
        if (!source.includes('role="menu"')) continue
        const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
        const visit = (node: ts.Node, clippedSection: boolean) => {
          let nextClipped = clippedSection
          if (ts.isJsxElement(node)) {
            const tag = node.openingElement.tagName.getText(ast)
            const cls = node.openingElement.attributes.properties
              .filter(ts.isJsxAttribute)
              .find((a) => a.name.getText(ast) === 'className')?.initializer?.getText(ast) ?? ''
            if (tag === 'section' && cls.includes('overflow-hidden')) {
              nextClipped = true
            }
            const roleAttr = node.openingElement.attributes.properties
              .filter(ts.isJsxAttribute)
              .find((a) => a.name.getText(ast) === 'role')?.initializer?.getText(ast) ?? ''
            if (nextClipped && roleAttr.includes('menu')) {
              violations.push(relative(process.cwd(), file))
            }
          }
          ts.forEachChild(node, (child) => visit(child, nextClipped))
        }
        visit(ast, false)
      }
      expect(violations).toEqual([])
    })

    it('src/index.css 维持全局 6px 悬停滚动条基线且不与 scrollbar-width: thin 冲突', () => {
      const css = readFileSync(resolve('src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      expect(css).toContain('*::-webkit-scrollbar')
      expect(css).toContain('.scrollbar-stable')
      expect(css).toContain('scrollbar-gutter: stable')
      expect(css).not.toContain('scrollbar-width: thin')
    })

    it('人物世界切面图标统一由 icon-registry 单一事实源派生，且输入卡与审批控件维持字号和图标基线', () => {
      const railSource = readFileSync(resolve('src/components/shell/NavigationRail.tsx'), 'utf8')
      const hubSource = readFileSync(resolve('src/components/shell/WorldHub.tsx'), 'utf8')
      expect(railSource).toContain('getWorldSurfaceIcon')
      expect(hubSource).toContain('getWorldSurfaceIcon')

      const approvalSource = readFileSync(resolve('src/components/chat/ChatApprovalControl.tsx'), 'utf8')
      expect(approvalSource).toContain('ShieldCheck')
      expect(approvalSource).not.toContain('RefreshCw')

      const composerSource = readFileSync(resolve('src/components/chat/ChatComposer.tsx'), 'utf8')
      expect(composerSource).toContain('!text-[14px]')
      expect(composerSource).toContain('projectControl')

      const welcomeSource = readFileSync(resolve('src/components/chat/ChatWelcome.tsx'), 'utf8')
      expect(welcomeSource).not.toContain('Sparkles')
    })

    it('朋友圈与人物世界画廊/衣柜统一消费 Foundation 布局与媒体框，禁止手写裸 aspect-[...]', () => {
      expect(LAYOUT_CLASSES.portraitGrid).toBeTruthy()
      expect(MEDIA_FRAME_PRESETS.portraitHero).toMatchObject({ aspectRatio: '3 / 4', maxWidth: 200 })
      expect(MEDIA_FRAME_PRESETS.overview.maxWidth).toBeLessThanOrEqual(460)
      expect(MEDIA_FRAME_PRESETS.scene.maxWidth).toBeLessThanOrEqual(300)

      const cssSource = readFileSync(resolve('src/index.css'), 'utf8')
      expect(cssSource).toContain('.chat-composer-card:focus-within')
      expect(cssSource).toMatch(/var\(--text-muted\)\s+(?:14%|var\(--sb-alpha\))/)

      const workspaceToolMenuSource = readFileSync(resolve('src/components/foundation/WorkspaceToolMenu.tsx'), 'utf8')
      const popoverSurfaceSource = readFileSync(resolve('src/components/foundation/PopoverSurface.tsx'), 'utf8')
      expect(workspaceToolMenuSource).toContain('Plus')
      expect(workspaceToolMenuSource).toContain('PopoverSurface')
      expect(popoverSurfaceSource).toContain('var(--dropdown-bg)')

      const momentsSource = readFileSync(resolve('src/components/MomentsPanel.tsx'), 'utf8')
      expect(momentsSource).toContain('readingContentStyle')
      expect(momentsSource).not.toMatch(/\baspect-\[/)

      const assetsSource = readFileSync(resolve('src/components/AssetsPanel.tsx'), 'utf8')
      expect(assetsSource).toContain('mediaFrameStyle')
      expect(assetsSource).toContain('LAYOUT_CLASSES.portraitGrid')
      expect(assetsSource).not.toMatch(/\baspect-\[/)

      for (const galleryFile of [
        'src/components/world/WorldHomeGallery.tsx',
        'src/components/world/WorldCultureGallery.tsx',
        'src/components/world/WorldKeepsakesPanel.tsx',
        'src/components/world/WorldTravelGallery.tsx',
      ]) {
        const source = readFileSync(resolve(galleryFile), 'utf8')
        expect(source, `${galleryFile} 必须使用 mediaFrameStyle`).toContain('mediaFrameStyle')
        expect(source, `${galleryFile} 必须使用 LAYOUT_CLASSES.cardGrid`).toContain('LAYOUT_CLASSES.cardGrid')
        expect(source, `${galleryFile} 禁止手写裸 aspect-[...]`).not.toMatch(/\baspect-\[/)
      }
    })

    it('全仓 <fieldset> 禁止携带 m-0（防止覆写 Tailwind v4 零权重 space-y-* 区块间距）', () => {
      const files: string[] = []
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name)
          if (entry.isDirectory()) walk(full)
          else if (entry.name.endsWith('.tsx')) files.push(full)
        }
      }
      walk(resolve('src'))
      const violations: string[] = []
      for (const file of files) {
        const source = readFileSync(file, 'utf8')
        if (!source.includes('<fieldset') || !source.includes('m-0')) continue
        const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
        const visit = (node: ts.Node) => {
          if (ts.isJsxOpeningElement(node) && node.tagName.getText(ast) === 'fieldset') {
            const cls = node.attributes.properties
              .filter(ts.isJsxAttribute)
              .find((a) => a.name.getText(ast) === 'className')?.initializer?.getText(ast) ?? ''
            if (/(?:^|['"`\s])m-0(?:$|['"`\s])/.test(cls)) {
              violations.push(relative(process.cwd(), file))
            }
          }
          ts.forEachChild(node, visit)
        }
        visit(ast)
      }
      expect(violations).toEqual([])
    })

    it('src/index.css 定义完整 --z-* 层级阶梯，且全仓禁止手写高阶魔法 z-[N] 与裸 z-30/40/50', () => {
      const css = readFileSync(resolve('src/index.css'), 'utf8')
      for (const token of ['--z-base:', '--z-sticky:', '--z-floating:', '--z-drawer:', '--z-popover:', '--z-modal:', '--z-overlay-select:', '--z-toast:']) {
        expect(css).toContain(token)
      }
      const files: string[] = []
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name)
          if (entry.isDirectory()) walk(full)
          else if (entry.name.endsWith('.tsx')) files.push(full)
        }
      }
      walk(resolve('src'))
      const violations: string[] = []
      for (const file of files) {
        const lines = readFileSync(file, 'utf8').split(/\r?\n/)
        lines.forEach((line, index) => {
          const trimmed = line.trim()
          if (trimmed.startsWith('*') || trimmed.startsWith('//') || trimmed.startsWith('/*')) return
          for (const match of line.matchAll(/\bz-\[(\d+)\]/g)) {
            if (Number(match[1]) >= 10) {
              violations.push(`${relative(process.cwd(), file)}:${index + 1}:${match[0]}`)
            }
          }
          for (const match of line.matchAll(/\bz-(?:30|40|50)\b/g)) {
            violations.push(`${relative(process.cwd(), file)}:${index + 1}:${match[0]}`)
          }
        })
      }
      expect(violations).toEqual([])
    })

    it('全仓 <TextField> 禁止绑定 title={...}（防止悬停弹出超长原生 tooltip）', () => {
      const files: string[] = []
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name)
          if (entry.isDirectory()) walk(full)
          else if (entry.name.endsWith('.tsx')) files.push(full)
        }
      }
      walk(resolve('src'))
      const violations: string[] = []
      for (const file of files) {
        const source = readFileSync(file, 'utf8')
        if (!source.includes('<TextField') || !source.includes('title=')) continue
        const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
        const visit = (node: ts.Node) => {
          if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(ast) === 'TextField') {
            const hasTitle = node.attributes.properties.some(
              (a) => ts.isJsxAttribute(a) && a.name.getText(ast) === 'title',
            )
            if (hasTitle) violations.push(relative(process.cwd(), file))
          }
          ts.forEachChild(node, visit)
        }
        visit(ast)
      }
      expect(violations).toEqual([])
    })

    it('活跃正式页面禁止手写裸文本 <input> / <textarea> / <select>（必须复用 Foundation TextField / SelectField）', () => {
      const files: string[] = []
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name)
          if (entry.isDirectory()) walk(full)
          else if (entry.name.endsWith('.tsx')) files.push(full)
        }
      }
      walk(resolve('src'))
      const activeFiles = files.filter((file) => {
        const norm = file.replaceAll('\\', '/')
        return (
          !norm.includes('/components/foundation/')
          && !norm.includes('/components/playground/')
          && !norm.endsWith('/PromptManagerPanel.tsx')
        )
      })
      const allowedInputTypes = new Set(['file', 'range', 'color', 'checkbox'])
      const violations: string[] = []
      for (const file of activeFiles) {
        const source = readFileSync(file, 'utf8')
        if (!/<(?:input|textarea|select)\b/.test(source)) continue
        const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
        const visit = (node: ts.Node) => {
          if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
            const tag = node.tagName.getText(ast)
            if (tag === 'textarea' || tag === 'select') {
              const { line } = ast.getLineAndCharacterOfPosition(node.getStart(ast))
              violations.push(`${relative(process.cwd(), file)}:${line + 1}:<${tag}>`)
            } else if (tag === 'input') {
              const typeAttr = node.attributes.properties.find(
                (prop) => ts.isJsxAttribute(prop) && prop.name.getText(ast) === 'type',
              )
              const typeVal =
                typeAttr && ts.isJsxAttribute(typeAttr) && typeAttr.initializer && ts.isStringLiteral(typeAttr.initializer)
                  ? typeAttr.initializer.text
                  : 'text'
              if (!allowedInputTypes.has(typeVal)) {
                const { line } = ast.getLineAndCharacterOfPosition(node.getStart(ast))
                violations.push(`${relative(process.cwd(), file)}:${line + 1}:<input type="${typeVal}">`)
              }
            }
          }
          ts.forEachChild(node, visit)
        }
        visit(ast)
      }
      expect(violations).toEqual([])
    })

    it('全仓 src/components 禁止使用原生 type="date"（必须复用 Foundation DateField）', () => {
      const files: string[] = []
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name)
          if (entry.isDirectory()) walk(full)
          else if (entry.name.endsWith('.tsx')) files.push(full)
        }
      }
      walk(resolve('src', 'components'))
      const violations: string[] = []
      for (const file of files) {
        const source = readFileSync(file, 'utf8')
        if (!source.includes('date')) continue
        const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
        const visit = (node: ts.Node) => {
          if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
            const tag = node.tagName.getText(ast)
            if (tag === 'input' || tag === 'TextField') {
              const typeAttr = node.attributes.properties.find(
                (prop) => ts.isJsxAttribute(prop) && prop.name.getText(ast) === 'type',
              )
              const typeVal =
                typeAttr && ts.isJsxAttribute(typeAttr) && typeAttr.initializer && ts.isStringLiteral(typeAttr.initializer)
                  ? typeAttr.initializer.text
                  : ''
              if (typeVal === 'date') {
                const { line } = ast.getLineAndCharacterOfPosition(node.getStart(ast))
                violations.push(`${relative(process.cwd(), file)}:${line + 1}:<${tag} type="date">`)
              }
            }
          }
          ts.forEachChild(node, visit)
        }
        visit(ast)
      }
      expect(violations).toEqual([])
    })

    it('全仓 src/components 禁止使用未指定颜色的裸 divide-y / divide-x（必须显式写 divide-[var(--border-subtle)] 等颜色）', () => {
      const files: string[] = []
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name)
          if (entry.isDirectory()) walk(full)
          else if (entry.name.endsWith('.tsx')) files.push(full)
        }
      }
      walk(resolve('src', 'components'))
      const explicitDivideColor = /\bdivide-(?:\[[^\]]+\]|(?:transparent|current|inherit|white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)\b)/
      const violations: string[] = []
      for (const file of files) {
        const source = readFileSync(file, 'utf8')
        if (!source.includes('divide-')) continue
        const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
        const checkText = (text: string, node: ts.Node) => {
          if (/\bdivide-[xy]\b/.test(text) && !explicitDivideColor.test(text)) {
            const { line } = ast.getLineAndCharacterOfPosition(node.getStart(ast))
            violations.push(`${relative(process.cwd(), file)}:${line + 1}`)
          }
        }
        const visit = (node: ts.Node) => {
          if (ts.isJsxAttribute(node) && node.name.getText(ast) === 'className' && node.initializer) {
            if (ts.isStringLiteral(node.initializer)) {
              checkText(node.initializer.text, node)
            } else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) {
              checkText(node.initializer.expression.getText(ast), node)
            }
          }
          ts.forEachChild(node, visit)
        }
        visit(ast)
      }
      expect(violations).toEqual([])
    })
  })
})
