import { describe, expect, it } from 'vitest'
import {
  buildVisualAnnotateSrcDoc,
  buildWebviewVisualAnnotateScript,
  diffElementAdjustments,
  formatAdjustedElementAnnotation,
  formatBrowserConsoleErrorsAnnotation,
  formatRegionAnnotation,
  MSG_PICK_ELEMENT,
  MSG_PICK_REGION,
  normalizeWebviewAddress,
  parseVisualAnnotateMessage,
  parseWebviewConsoleAnnotateMessage,
  validateLocalPreviewUrl,
  WEBVIEW_PICK_CONSOLE_PREFIX,
} from '../../src/components/chat/right-dock/preview/visual-annotation-format'

describe('Batch B visual annotate helpers (region select + style Adjust + local preview)', () => {
  it('injects mode-specific script and leaves browse mode untouched', () => {
    const html = '<html><body><button id="cta">保存</button></body></html>'
    expect(buildVisualAnnotateSrcDoc(html, 'browse', 'tok-b')).toBe(html)
    const elemDoc = buildVisualAnnotateSrcDoc(html, 'element', 'tok-b')
    expect(elemDoc).toContain('__ma_va_hover')
    expect(elemDoc).toContain('tok-b')
    const regionDoc = buildVisualAnnotateSrcDoc(html, 'region', 'tok-b')
    expect(regionDoc).toContain('__ma_va_box')
    expect(regionDoc).toContain('"mode":"region"')
  })

  it('computes minimal Adjust style diffs and formats element annotation with before -> after', () => {
    const original = {
      text: '立即发布',
      fontSize: '13px',
      padding: '8px 14px',
      color: '#ffffff',
      backgroundColor: '#0f766e',
      borderRadius: '8px',
    }
    const draft = {
      ...original,
      text: '确认发布',
      fontSize: '15px',
      backgroundColor: '#1d4ed8',
    }
    const diffs = diffElementAdjustments(original, draft)
    expect(diffs).toHaveLength(3)
    expect(diffs.map((d) => d.field)).toEqual(['text', 'fontSize', 'backgroundColor'])

    const msg = formatAdjustedElementAnnotation({
      sourceLabel: 'http://localhost:5173/',
      element: {
        tagName: 'button',
        selector: '#primary-cta',
        textSnippet: '立即发布',
        htmlSnippet: '<button id="primary-cta">立即发布</button>',
        styles: original,
      },
      adjustments: diffs,
      comment: '按试调结果更新主按钮样式',
    })
    expect(msg).toContain('参考样式试调')
    expect(msg).toContain('`13px` → `15px`')
    expect(msg).toContain('`#0f766e` → `#1d4ed8`')
    expect(msg).toContain('按试调结果更新主按钮样式')
  })

  it('validates element and region postMessage payloads with token guard', () => {
    // 错误 token 必须被拒绝
    expect(parseVisualAnnotateMessage({
      type: MSG_PICK_REGION,
      token: 'bad-token',
      payload: { x: 10, y: 20, width: 100, height: 60 },
    }, 'tok-1')).toBeNull()

    const parsedElem = parseVisualAnnotateMessage({
      type: MSG_PICK_ELEMENT,
      token: 'tok-1',
      payload: {
        tagName: 'h1',
        selector: '#hero-title',
        textSnippet: '标题',
        htmlSnippet: '<h1 id="hero-title">标题</h1>',
        styles: { text: '标题', fontSize: '20px', padding: '0px', color: '#111111', backgroundColor: '', borderRadius: '0px' },
      },
    }, 'tok-1')
    expect(parsedElem?.kind).toBe('element')

    const parsedRegion = parseVisualAnnotateMessage({
      type: MSG_PICK_REGION,
      token: 'tok-1',
      payload: {
        x: 24,
        y: 40,
        width: 240,
        height: 96,
        viewportWidth: 640,
        viewportHeight: 480,
        coveredElements: [{ selector: '#primary-cta', tagName: 'button', text: '立即发布' }],
      },
    }, 'tok-1')
    expect(parsedRegion?.kind).toBe('region')
    if (parsedRegion?.kind === 'region') {
      const formatted = formatRegionAnnotation({
        sourceLabel: 'preview/release-card.html',
        region: parsedRegion.region,
        comment: '把这块操作区改成右对齐',
      })
      expect(formatted).toContain('[页面区域批注]')
      expect(formatted).toContain('(24, 40) 240×96px')
      expect(formatted).toContain('#primary-cta')
      expect(formatted).toContain('把这块操作区改成右对齐')
    }
  })

  it('validates local preview URLs and rejects unsafe schemes', () => {
    expect(validateLocalPreviewUrl('http://localhost:5173/dashboard')).toEqual({
      ok: true,
      url: 'http://localhost:5173/dashboard',
      isLocalhost: true,
    })
    expect(validateLocalPreviewUrl('127.0.0.1:3000')).toEqual({
      ok: true,
      url: 'http://127.0.0.1:3000/',
      isLocalhost: true,
    })
    expect(validateLocalPreviewUrl('https://example.com/')).toEqual({
      ok: true,
      url: 'https://example.com/',
      isLocalhost: false,
    })
    expect(validateLocalPreviewUrl('file:///etc/passwd').ok).toBe(false)
    expect(validateLocalPreviewUrl('javascript:alert(1)').ok).toBe(false)
  })

  it('normalizes webview addresses for both localhost and public sites', () => {
    expect(normalizeWebviewAddress('localhost:5173/demo')).toEqual({
      ok: true,
      url: 'http://localhost:5173/demo',
      isLocalhost: true,
    })
    expect(normalizeWebviewAddress('127.0.0.1:3000')).toEqual({
      ok: true,
      url: 'http://127.0.0.1:3000/',
      isLocalhost: true,
    })
    expect(normalizeWebviewAddress('baidu.com')).toEqual({
      ok: true,
      url: 'https://baidu.com/',
      isLocalhost: false,
    })
    expect(normalizeWebviewAddress('javascript:alert(1)').ok).toBe(false)
    expect(normalizeWebviewAddress('file:///etc/passwd').ok).toBe(false)
    expect(normalizeWebviewAddress('https://user:pass@example.com').ok).toBe(false)
  })

  it('builds idempotent webview annotate scripts and parses console-channel payloads and console errors', () => {
    const browseScript = buildWebviewVisualAnnotateScript('browse', 'tok-w')
    expect(browseScript).toContain('window.__maVaCleanup')
    expect(browseScript).toContain('"mode":"browse"')

    const elementScript = buildWebviewVisualAnnotateScript('element', 'tok-w')
    expect(elementScript).toContain(WEBVIEW_PICK_CONSOLE_PREFIX)
    expect(elementScript).toContain('__maVaApplyAdjust')

    const validConsole = WEBVIEW_PICK_CONSOLE_PREFIX + JSON.stringify({
      type: MSG_PICK_ELEMENT,
      token: 'tok-w',
      payload: {
        tagName: 'button',
        selector: '#submit',
        textSnippet: '提交',
        htmlSnippet: '<button id="submit">提交</button>',
        styles: { text: '提交', fontSize: '14px', padding: '6px 12px', color: '#ffffff', backgroundColor: '#111827', borderRadius: '8px' },
      },
    })
    expect(parseWebviewConsoleAnnotateMessage(validConsole, 'tok-w')?.kind).toBe('element')
    expect(parseWebviewConsoleAnnotateMessage(validConsole, 'wrong-tok')).toBeNull()
    expect(parseWebviewConsoleAnnotateMessage('normal console log', 'tok-w')).toBeNull()

    const errText = formatBrowserConsoleErrorsAnnotation({
      url: 'http://localhost:5173/',
      errors: [{ message: 'Uncaught TypeError: Cannot read properties of undefined', sourceId: 'App.tsx', line: 42 }],
    })
    expect(errText).toContain('[浏览器控制台报错]')
    expect(errText).toContain('http://localhost:5173/')
    expect(errText).toContain('App.tsx:42')
    expect(errText).toContain('Uncaught TypeError')
  })
})
