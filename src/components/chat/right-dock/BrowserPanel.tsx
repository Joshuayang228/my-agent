import {
  ArrowLeft,
  ArrowRight,
  Bug,
  ExternalLink,
  Globe,
  LoaderCircle,
  MousePointerClick,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FocusEvent, FormEvent, KeyboardEvent } from 'react'
import { Badge } from '../../foundation/Badge'
import { Button } from '../../foundation/Button'
import { EmptyState } from '../../foundation/EmptyState'
import { ErrorState } from '../../foundation/ErrorState'
import { IconButton } from '../../foundation/IconButton'
import { TextField } from '../../foundation/TextField'
import { Tooltip } from '../../foundation/Tooltip'
import { AnnotationBar, type AnnotationAnchorRect } from './preview/AnnotationBar'
import { AnnotationQueueDrawer } from './preview/AnnotationQueueDrawer'
import { HtmlStyleInspectorBody } from './preview/HtmlStyleInspectorBody'
import {
  PICKER_PINS_MESSAGE_TYPE,
  PICKER_PIN_CLICK_MESSAGE_TYPE,
  PICKER_STYLE_APPLY_MESSAGE_TYPE,
  PICKER_STYLE_RESET_MESSAGE_TYPE,
  PICKER_TOGGLE_MESSAGE_TYPE,
  buildWebviewHtmlPickerBootstrapScript,
  buildWebviewHtmlPickerDispatchScript,
  diffHtmlInlineStyles,
  formatAnnotationQueueForChat,
  formatHtmlElementAnnotation,
  parseHtmlPickerMessage,
  parseWebviewHtmlPickerConsoleMessage,
  type HtmlInlineStyleSnapshot,
  type HtmlPickedElement,
  type HtmlPickerPinItem,
} from './preview/annotation-format'
import {
  addWorkspaceAnnotation,
  clearWorkspaceAnnotations,
  removeWorkspaceAnnotation,
  setActiveWorkspaceAnnotationId,
  setFileAnnotateMode,
  subscribeHtmlStylePreview,
  toggleFileAnnotateMode,
  useFileAnnotateMode,
  useWorkspaceAnnotationState,
} from './preview/annotation-store'
import {
  formatBrowserConsoleErrorsAnnotation,
  normalizeWebviewAddress,
} from './preview/visual-annotation-format'

export type BrowserPanelPreviewResolution =
  | { ok: true; address: string; state: 'ready' | 'empty'; documentHtml?: string; emptyDescription?: string }
  | { ok: false; error: string }

export interface BrowserPanelPreviewData {
  initialAddress: string
  initialState: 'ready' | 'loading' | 'error' | 'empty'
  documentHtml: string
  maxFrameWidth?: number
  iframeTitle?: string
  emptyDescription?: string
  errorTitle?: string
  errorDescription?: string
  resolveAddress?: (raw: string) => BrowserPanelPreviewResolution
}

interface ElectronWebviewHandle extends HTMLElement {
  canGoBack?: () => boolean
  canGoForward?: () => boolean
  goBack?: () => void
  goForward?: () => void
  reload?: () => void
  executeJavaScript?: (code: string, userGesture?: boolean) => Promise<unknown>
}

interface CapturedConsoleError {
  message: string
  sourceId?: string
  line?: number
}

function toSandboxDocument(source: string): string {
  const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:;">'
  if (source.includes('<head')) return source.replace('<head>', `<head>${policy}`)
  if (source.includes('<html')) return source.replace('<html>', `<html><head>${policy}</head>`)
  const escaped = source.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] || c))
  return `<!doctype html><html><head>${policy}</head><body><pre>${escaped}</pre></body></html>`
}

function formatWebviewLoadError(url: string, errorCode?: number, errorDescription?: string): string {
  if (errorCode === -102 || errorDescription === 'ERR_CONNECTION_REFUSED') {
    return `无法连接到本地或目标服务（${url}），请确认开发服务器已启动`
  }
  if (errorCode === -105 || errorDescription === 'ERR_NAME_NOT_RESOLVED') {
    return `域名解析失败（${url}），请检查网址拼写或网络连接`
  }
  return errorDescription ? `网页加载失败（${errorDescription}）` : '网页加载失败，请检查地址或网络连接'
}

function isLocalHostname(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]'
  } catch {
    return false
  }
}

/**
 * 背景：外部站点普遍拒绝 iframe 嵌入且需要登录态/Cookie 隔离，同时研发期需要在侧栏直连 localhost 并对元素画框批注、试调样式后发给 AI。
 * 设计意图：Electron 运行时直连受控隔离 `<webview>`（放开公网与 localhost，支持前进/后退/外开、Console 报错采集），
 * 并与 HTML 预览共用同一套元素拾取、编号图钉、就地试调样式、编号注释草稿篮与 `Ctrl+Shift+.` 批注流；非 Electron 运行时保留 `browser:load` + 零权限 sandbox iframe 兜底。
 * 关键约束：严禁放开 `<webview>` preload/Node 权限；`canGoBack` / `executeJavaScript` 必须在 `dom-ready` 后调用；严禁引入裸 HTML 表单控件。
 */
export function BrowserPanel({
  previewData,
  onTakeToChat,
  active = true,
}: {
  previewData?: BrowserPanelPreviewData
  onTakeToChat?: (opts: { text: string; directSend?: boolean }) => void
  active?: boolean
} = {}) {
  const [address, setAddress] = useState(() => previewData?.initialAddress ?? 'https://example.com/')
  const [draft, setDraft] = useState(() => previewData?.initialAddress ?? 'https://example.com/')
  const [document, setDocument] = useState<string | null>(() =>
    previewData ? (previewData.initialState === 'ready' ? previewData.documentHtml : null) : null,
  )
  const [webviewUrl, setWebviewUrl] = useState<string | null>(null)
  const [webviewLoading, setWebviewLoading] = useState(false)
  const [canGoBack, setCanGoBack] = useState(false)
  const [canGoForward, setCanGoForward] = useState(false)
  const { items: allAnnotations, pinsVisible } = useWorkspaceAnnotationState()
  const annotateMode = useFileAnnotateMode(address)
  const [picked, setPicked] = useState<HtmlPickedElement | null>(null)
  const [styleOpen, setStyleOpen] = useState(false)
  const [styleDraft, setStyleDraft] = useState<HtmlInlineStyleSnapshot | null>(null)
  const [consoleErrors, setConsoleErrors] = useState<CapturedConsoleError[]>([])

  const webviewRef = useRef<ElectronWebviewHandle | null>(null)
  const domReadyRef = useRef(false)
  const annotateModeRef = useRef(annotateMode)
  annotateModeRef.current = annotateMode
  const addressRef = useRef(address)
  addressRef.current = address
  const pinsVisibleRef = useRef(pinsVisible)
  pinsVisibleRef.current = pinsVisible
  const isElectronRuntime = typeof navigator !== 'undefined' && /\bElectron\b/i.test(navigator.userAgent)

  const [error, setError] = useState<string | null>(() =>
    previewData?.initialState === 'error' ? (previewData.errorDescription ?? '无法打开此页面') : null,
  )
  const [addressError, setAddressError] = useState<string | null>(null)
  const [emptyDescription, setEmptyDescription] = useState<string>(() =>
    previewData?.emptyDescription ?? '输入网址或本地开发地址（如 localhost:5173 或 baidu.com）',
  )
  const [loading, setLoading] = useState(() => previewData?.initialState === 'loading')
  const [revision, setRevision] = useState(0)
  const mountedRef = useRef(true)
  const requestIdRef = useRef<string | null>(null)

  const channelToken = useMemo(
    () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `wb-${Math.random().toString(36).slice(2)}`),
    [webviewUrl, revision],
  )
  const channelTokenRef = useRef(channelToken)
  channelTokenRef.current = channelToken

  const htmlPins = useMemo<HtmlPickerPinItem[]>(() => {
    const list: HtmlPickerPinItem[] = []
    allAnnotations.forEach((item, idx) => {
      if (item.filePath === address && item.selector) {
        list.push({
          id: item.id,
          num: idx + 1,
          selector: item.selector,
          comment: item.comment,
        })
      }
    })
    return list
  }, [allAnnotations, address])
  const htmlPinsRef = useRef(htmlPins)
  htmlPinsRef.current = htmlPins

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      const requestId = requestIdRef.current
      if (!previewData && requestId) void window.electronAPI.browser.cancel(requestId)
    }
  }, [previewData])

  const syncNavCapabilities = useCallback(() => {
    const view = webviewRef.current
    if (!view || !domReadyRef.current) return
    try {
      setCanGoBack(Boolean(view.canGoBack?.()))
      setCanGoForward(Boolean(view.canGoForward?.()))
    } catch { /* ignore */ }
  }, [])

  const dispatchToWebview = useCallback((message: Record<string, unknown>) => {
    const view = webviewRef.current
    if (!view || !domReadyRef.current || !view.executeJavaScript) return
    void view.executeJavaScript(buildWebviewHtmlPickerDispatchScript(message), false).catch(() => {})
  }, [])

  const sendStyleToWebview = useCallback((selector: string, nextDraft: HtmlInlineStyleSnapshot | null) => {
    if (!selector) return
    if (nextDraft) {
      dispatchToWebview({
        type: PICKER_STYLE_APPLY_MESSAGE_TYPE,
        token: channelTokenRef.current,
        selector,
        styles: nextDraft,
      })
    } else {
      dispatchToWebview({
        type: PICKER_STYLE_RESET_MESSAGE_TYPE,
        token: channelTokenRef.current,
        selector,
      })
    }
  }, [dispatchToWebview])

  const bootstrapWebviewPicker = useCallback(() => {
    const view = webviewRef.current
    if (!view || !domReadyRef.current || !view.executeJavaScript) return
    const token = channelTokenRef.current
    const activeFlag = annotateModeRef.current
    void view.executeJavaScript(buildWebviewHtmlPickerBootstrapScript(token, activeFlag), false)
      .then(() => {
        dispatchToWebview({ type: PICKER_TOGGLE_MESSAGE_TYPE, token, active: activeFlag })
        dispatchToWebview({
          type: PICKER_PINS_MESSAGE_TYPE,
          token,
          pins: htmlPinsRef.current,
          visible: activeFlag && pinsVisibleRef.current,
        })
      })
      .catch(() => {})
  }, [dispatchToWebview])

  useEffect(() => {
    if (previewData || !isElectronRuntime || !webviewUrl) return
    return subscribeHtmlStylePreview((event) => {
      if (event.filePath !== addressRef.current) return
      sendStyleToWebview(event.selector, event.draft)
    })
  }, [previewData, isElectronRuntime, webviewUrl, sendStyleToWebview])

  useEffect(() => {
    const view = webviewRef.current
    domReadyRef.current = false
    setCanGoBack(false)
    setCanGoForward(false)
    if (!view || previewData || !isElectronRuntime || !webviewUrl) return

    const onDomReady = () => {
      domReadyRef.current = true
      syncNavCapabilities()
      bootstrapWebviewPicker()
    }
    const onStartLoading = () => setWebviewLoading(true)
    const onStopLoading = () => {
      setWebviewLoading(false)
      syncNavCapabilities()
      bootstrapWebviewPicker()
    }
    const onFailLoad = (event: Event & { errorCode?: number; errorDescription?: string; validatedURL?: string; isMainFrame?: boolean }) => {
      setWebviewLoading(false)
      if (event.isMainFrame === false || event.errorCode === -3) return
      setError(formatWebviewLoadError(event.validatedURL || webviewUrl, event.errorCode, event.errorDescription))
    }
    const onNavigate = (event: Event & { url?: string; isMainFrame?: boolean }) => {
      if (event.isMainFrame === false || !event.url) return
      if (/^https?:\/\//i.test(event.url)) {
        setAddress(event.url)
        setDraft(event.url)
      }
      setPicked(null)
      setStyleDraft(null)
      setStyleOpen(false)
      setConsoleErrors([])
      syncNavCapabilities()
    }
    const onNavigateInPage = (event: Event & { url?: string; isMainFrame?: boolean }) => {
      if (event.isMainFrame === false || !event.url) return
      if (/^https?:\/\//i.test(event.url)) {
        setAddress(event.url)
        setDraft(event.url)
      }
      syncNavCapabilities()
    }
    const onConsoleMessage = (event: Event & { level?: number; message?: string; sourceId?: string; line?: number }) => {
      const msg = event.message ?? ''
      const raw = parseWebviewHtmlPickerConsoleMessage(msg)
      if (raw) {
        if (raw.type === PICKER_PIN_CLICK_MESSAGE_TYPE && raw.token === channelTokenRef.current && typeof raw.id === 'string') {
          const rawRect = raw.rect as Record<string, unknown> | undefined
          const webviewRect = webviewRef.current?.getBoundingClientRect()
          const anchorRect = (
            rawRect
            && webviewRect
            && typeof rawRect.top === 'number'
            && typeof rawRect.left === 'number'
            && typeof rawRect.width === 'number'
            && typeof rawRect.height === 'number'
          )
            ? {
                top: webviewRect.top + rawRect.top,
                left: webviewRect.left + rawRect.left,
                bottom: webviewRect.top + (typeof rawRect.bottom === 'number' ? rawRect.bottom : rawRect.top + rawRect.height),
                right: webviewRect.left + (typeof rawRect.right === 'number' ? rawRect.right : rawRect.left + rawRect.width),
                width: rawRect.width,
                height: rawRect.height,
              }
            : null
          setFileAnnotateMode(addressRef.current, true)
          setActiveWorkspaceAnnotationId(raw.id, anchorRect)
          return
        }
        if (!annotateModeRef.current) return
        const parsed = parseHtmlPickerMessage(raw, channelTokenRef.current)
        if (parsed) {
          setPicked(parsed)
          setStyleOpen(false)
          setStyleDraft(parsed.styles ?? null)
        }
        return
      }
      if ((event.level ?? 0) >= 3 && msg.trim()) {
        setConsoleErrors((prev) => {
          const text = msg.trim().slice(0, 300)
          const last = prev[prev.length - 1]
          if (last && last.message === text && last.line === event.line) return prev
          return [...prev.slice(-19), { message: text, sourceId: event.sourceId || undefined, line: event.line }]
        })
      }
    }

    view.addEventListener('dom-ready', onDomReady)
    view.addEventListener('did-start-loading', onStartLoading)
    view.addEventListener('did-stop-loading', onStopLoading)
    view.addEventListener('did-fail-load', onFailLoad as EventListener)
    view.addEventListener('did-navigate', onNavigate as EventListener)
    view.addEventListener('did-navigate-in-page', onNavigateInPage as EventListener)
    view.addEventListener('console-message', onConsoleMessage as EventListener)
    return () => {
      domReadyRef.current = false
      view.removeEventListener('dom-ready', onDomReady)
      view.removeEventListener('did-start-loading', onStartLoading)
      view.removeEventListener('did-stop-loading', onStopLoading)
      view.removeEventListener('did-fail-load', onFailLoad as EventListener)
      view.removeEventListener('did-navigate', onNavigate as EventListener)
      view.removeEventListener('did-navigate-in-page', onNavigateInPage as EventListener)
      view.removeEventListener('console-message', onConsoleMessage as EventListener)
    }
  }, [previewData, isElectronRuntime, webviewUrl, revision, syncNavCapabilities, bootstrapWebviewPicker])

  useEffect(() => {
    if (previewData || !isElectronRuntime || !webviewUrl) return
    dispatchToWebview({
      type: PICKER_TOGGLE_MESSAGE_TYPE,
      token: channelToken,
      active: annotateMode,
    })
    dispatchToWebview({
      type: PICKER_PINS_MESSAGE_TYPE,
      token: channelToken,
      pins: htmlPins,
      visible: annotateMode && pinsVisible,
    })
    if (!annotateMode) {
      setPicked(null)
      setStyleOpen(false)
      setStyleDraft(null)
    }
  }, [annotateMode, htmlPins, pinsVisible, channelToken, previewData, isElectronRuntime, webviewUrl, dispatchToWebview])

  const load = async (forceReload = false) => {
    if (previewData) {
      if (forceReload && error) {
        setAddressError(null)
        setError(null)
        setLoading(false)
        setDocument(previewData.documentHtml)
        setRevision((value) => value + 1)
        return
      }
      if (previewData.resolveAddress) {
        const res = previewData.resolveAddress(draft)
        if (!res.ok) {
          setAddressError(res.error)
          return
        }
        setAddressError(null)
        setError(null)
        setLoading(false)
        setAddress(res.address)
        setDraft(res.address)
        if (res.state === 'empty') {
          setDocument(null)
          setEmptyDescription(res.emptyDescription ?? '没有可显示的本地页面样张。')
        } else {
          setDocument(res.documentHtml ?? previewData.documentHtml)
          setRevision((value) => value + 1)
        }
        return
      }
      setAddressError(null)
      setError(null)
      setLoading(false)
      setDocument(previewData.documentHtml)
      setRevision((value) => value + 1)
      return
    }

    const value = draft.trim()
    if (!value) return

    if (isElectronRuntime) {
      const normalized = normalizeWebviewAddress(value)
      if (!normalized.ok) {
        setAddressError(normalized.error)
        return
      }
      setAddressError(null)
      setError(null)
      setPicked(null)
      setStyleDraft(null)
      setStyleOpen(false)
      setConsoleErrors([])
      setAddress(normalized.url)
      setDraft(normalized.url)
      setWebviewLoading(true)
      if (!forceReload && webviewUrl === normalized.url && domReadyRef.current && webviewRef.current?.reload) {
        webviewRef.current.reload()
      } else {
        setWebviewUrl(normalized.url)
        setRevision((r) => r + 1)
      }
      return
    }

    if (loading) return
    const requestId = crypto.randomUUID()
    requestIdRef.current = requestId
    setAddressError(null)
    setLoading(true)
    setError(null)
    setWebviewUrl(null)
    setWebviewLoading(false)
    try {
      const result = await window.electronAPI.browser.load(value, requestId)
      if (!mountedRef.current || requestIdRef.current !== requestId) return
      if (!result.ok) {
        if (result.error !== '网页加载已取消') setError(result.error)
        return
      }
      setAddress(result.url)
      setDraft(result.url)
      setDocument(result.body)
      setWebviewUrl(result.url)
      setRevision((r) => r + 1)
    } catch {
      if (mountedRef.current && requestIdRef.current === requestId) setError('网页加载失败，请重试')
    } finally {
      if (requestIdRef.current === requestId) {
        requestIdRef.current = null
        if (mountedRef.current) setLoading(false)
      }
    }
  }

  const pickedStyleDiffs = useMemo(
    () => (picked?.styles && styleDraft ? diffHtmlInlineStyles(picked.styles, styleDraft) : []),
    [picked, styleDraft],
  )

  const pickedAnchorRect = useMemo<AnnotationAnchorRect | null>(() => {
    if (!picked?.rect || picked.rect.top === undefined || picked.rect.left === undefined) return null
    const webviewRect = webviewRef.current?.getBoundingClientRect()
    if (!webviewRect) return null
    return {
      top: webviewRect.top + picked.rect.top,
      left: webviewRect.left + picked.rect.left,
      bottom: webviewRect.top + (picked.rect.bottom ?? (picked.rect.top + picked.rect.height)),
      right: webviewRect.left + (picked.rect.right ?? (picked.rect.left + picked.rect.width)),
      width: picked.rect.width,
      height: picked.rect.height,
    }
  }, [picked])

  const activeWebview = !previewData && isElectronRuntime && Boolean(webviewUrl)
  const isLocalActive = activeWebview && isLocalHostname(address)
  const busy = loading || webviewLoading

  const pillButtonStyle = {
    borderColor: 'color-mix(in srgb, var(--border-color) 65%, transparent)',
    background: 'color-mix(in srgb, var(--card-bg) 94%, transparent)',
    color: 'var(--text-secondary)',
  }

  return <div className="workspace-surface-stage relative flex h-full min-h-0 flex-col" data-testid="workspace-browser-panel">
    <form className="workspace-subtoolbar flex shrink-0 select-none items-center gap-1.5 px-3" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void load() }}>
      <div className="flex shrink-0 items-center gap-1">
        {!previewData && isElectronRuntime && (
          <>
            <IconButton
              label="后退"
              size={28}
              className="!rounded-full border shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition"
              disabled={!canGoBack}
              onClick={() => { if (domReadyRef.current) webviewRef.current?.goBack?.() }}
              style={pillButtonStyle}
            >
              <ArrowLeft size={15} strokeWidth={1.75} />
            </IconButton>
            <IconButton
              label="前进"
              size={28}
              className="!rounded-full border shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition"
              disabled={!canGoForward}
              onClick={() => { if (domReadyRef.current) webviewRef.current?.goForward?.() }}
              style={pillButtonStyle}
            >
              <ArrowRight size={15} strokeWidth={1.75} />
            </IconButton>
          </>
        )}
        <IconButton type="submit" label={busy ? '正在加载' : '刷新页面'} size={28} disabled={loading} className="!rounded-full border shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition disabled:opacity-50" style={pillButtonStyle}>
          {busy ? <LoaderCircle size={15} strokeWidth={1.75} className="animate-spin" /> : <RefreshCw size={15} strokeWidth={1.75} />}
        </IconButton>
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-full border px-3 py-1 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition focus-within:border-[var(--accent)]" style={{ borderColor: addressError ? 'color-mix(in srgb, var(--danger) 60%, var(--border-color))' : 'color-mix(in srgb, var(--border-color) 65%, transparent)', background: 'color-mix(in srgb, var(--card-bg) 96%, transparent)' }}>
        {isLocalActive ? (
          <Badge tone="accent">本地</Badge>
        ) : (
          <Globe size={14} strokeWidth={1.75} className="shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
        )}
        <TextField
          appearance="embedded"
          aria-label="浏览器地址"
          aria-invalid={Boolean(addressError)}
          value={draft}
          placeholder="输入网址或 localhost:5173…"
          maxLength={2048}
          spellCheck={false}
          autoComplete="off"
          onFocus={(event: FocusEvent<HTMLInputElement>) => event.target.select()}
          onChange={(event: ChangeEvent<HTMLInputElement>) => setDraft(event.target.value)}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              setDraft(address)
              setAddressError(null)
              event.currentTarget.blur()
            }
          }}
          className="min-w-0 flex-1 text-[12px]"
        />
      </div>
      {activeWebview && !error && consoleErrors.length > 0 && onTakeToChat && (
        <IconButton
          data-testid="browser-console-errors-compact"
          label={`发送页面报错 (${consoleErrors.length})`}
          size={28}
          className="!rounded-full border shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition"
          onClick={() => {
            onTakeToChat({
              text: formatBrowserConsoleErrorsAnnotation({
                url: address,
                errors: consoleErrors,
              }),
            })
          }}
          style={{
            borderColor: 'color-mix(in srgb, var(--danger) 35%, transparent)',
            background: 'color-mix(in srgb, var(--card-bg) 94%, transparent)',
            color: 'var(--danger)',
          }}
        >
          <Bug size={15} strokeWidth={1.75} />
        </IconButton>
      )}
      {activeWebview && !error && (
        <Tooltip
          label={annotateMode ? '退出批注' : '批注'}
          shortcut="Ctrl+Shift+."
          side="bottom"
          align="end"
        >
          <IconButton
            data-testid="browser-annotate-toggle"
            label={annotateMode ? '退出批注 (Ctrl+Shift+.)' : '批注 (Ctrl+Shift+.)'}
            title=""
            aria-pressed={annotateMode}
            size={28}
            className="!rounded-full border shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition"
            onClick={() => toggleFileAnnotateMode(address)}
            style={annotateMode
              ? {
                  borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                  background: 'var(--accent-subtle)',
                  color: 'var(--accent-fg)',
                }
              : pillButtonStyle}
          >
            <MousePointerClick size={15} strokeWidth={1.75} aria-hidden="true" />
          </IconButton>
        </Tooltip>
      )}
      {!previewData && isElectronRuntime && (
        <IconButton
          label="在系统浏览器打开"
          size={28}
          className="!rounded-full border shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition"
          disabled={!webviewUrl}
          onClick={() => {
            if (webviewUrl) void window.electronAPI?.browser?.openExternal?.(address || webviewUrl)
          }}
          style={pillButtonStyle}
        >
          <ExternalLink size={15} strokeWidth={1.75} />
        </IconButton>
      )}
    </form>

    {addressError && (
      <p role="alert" className="shrink-0 border-b px-3 py-1.5 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--danger)' }}>
        {addressError}
      </p>
    )}
    {error ? (
      <div className="workspace-surface-stage flex min-h-0 flex-1 flex-col p-4">
        <ErrorState
          className="m-auto w-full max-w-md"
          title={previewData?.errorTitle ?? '网页加载失败'}
          description={error}
          action={<Button tone="accent" onClick={() => { void load(true) }}>重新加载</Button>}
        />
      </div>
    ) : (
      <div className="flex min-h-0 flex-1 flex-col px-3 pb-3 pt-1">
        <div className="workspace-surface-paper flex min-h-0 flex-1 flex-col overflow-hidden rounded-[var(--radius-card)] border">
          {activeWebview && webviewUrl ? (
            /* 背景：Electron <webview> 默认无 allowpopups 时会在底层直接吞掉所有 target="_blank" / window.open 点击，
               主进程的 setWindowOpenHandler 根本不会被触发（导致百度等站点的链接点了完全没反应）。
               设计意图：开启 allowpopups 把新窗口请求上抛给主进程 setWindowOpenHandler，由主进程统一 deny 弹窗并原地 loadURL。
               关键约束：依赖 electron/main/index.ts 中 webview setWindowOpenHandler 强制 return { action: 'deny' }；
               React 19 会把 boolean 值的非标准属性从 DOM 移除，必须传空字符串（而 @types/react 仍将 allowpopups 标为 boolean，故用对象展开绕过类型冲突）。 */
            <webview
              key={`${webviewUrl}:${revision}`}
              ref={webviewRef}
              src={webviewUrl}
              partition="persist:workspace-browser"
              {...({ allowpopups: '' } as Record<string, string>)}
              className="min-h-0 w-full flex-1 bg-white"
              style={{ display: 'flex', maxWidth: '100%' }}
              data-testid="workspace-browser-webview"
            />
          ) : loading && document == null ? (
            <div className="flex flex-1 items-center justify-center gap-2 text-[12px]" role="status" style={{ color: 'var(--text-secondary)' }}>
              <LoaderCircle size={16} className="animate-spin" />
              正在加载页面
            </div>
          ) : document == null ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <EmptyState
                variant="minimal"
                icon={<Globe size={18} />}
                title="还没有网页内容"
                description={emptyDescription}
              />
            </div>
          ) : (
            <iframe
              key={revision}
              title={previewData?.iframeTitle ?? '网页内容'}
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={previewData ? document : toSandboxDocument(document)}
              onError={!previewData ? () => setError('网页无法在内置隔离框架中显示，请尝试用系统浏览器打开') : undefined}
              className="mx-auto min-h-0 w-full flex-1 border-0"
              style={{ maxWidth: previewData?.maxFrameWidth ?? '100%' }}
            />
          )}
        </div>
      </div>
    )}

    {activeWebview && !error && onTakeToChat && (
      <AnnotationQueueDrawer
        items={allAnnotations}
        activeFilePath={address}
        shortcutActive={active && activeWebview && !error}
        onRemove={removeWorkspaceAnnotation}
        onClear={clearWorkspaceAnnotations}
        onSendAll={() => {
          if (!onTakeToChat || allAnnotations.length === 0) return
          const merged = formatAnnotationQueueForChat(allAnnotations)
          if (merged) onTakeToChat({ text: merged, directSend: true })
          clearWorkspaceAnnotations()
        }}
      />
    )}

    {activeWebview && !error && onTakeToChat && (
      <AnnotationBar
        testId="browser-annotation-bar"
        filePath={address}
        anchorLabel={picked ? picked.selector : null}
        anchorRect={pickedAnchorRect}
        excerpt={picked ? (picked.textSnippet || `<${picked.tagName}>`) : undefined}
        emptyHint={annotateMode ? '请在上方页面中点击任意元素以锁定批注目标' : '点击上方批注图标（Ctrl+Shift+.）后，即可点选页面任意元素'}
        placeholder="例如：把这个按钮改成次要样式并减小上下边距…"
        allowEmptyComment={pickedStyleDiffs.length > 0}
        leadingAction={picked?.styles ? (
          <IconButton
            type="button"
            data-testid="browser-adjust-toggle"
            label="样式试调"
            title="调整文本与样式"
            aria-pressed={styleOpen}
            size={28}
            className="!rounded-full border transition"
            style={{
              borderColor: styleOpen ? 'color-mix(in srgb, var(--accent) 45%, transparent)' : 'var(--border-subtle)',
              background: styleOpen ? 'var(--accent-subtle)' : 'var(--bg-secondary)',
              color: styleOpen ? 'var(--accent-fg)' : 'var(--text-secondary)',
            }}
            onClick={() => setStyleOpen((prev) => !prev)}
          >
            <SlidersHorizontal size={13} aria-hidden="true" />
          </IconButton>
        ) : undefined}
        expandedPanel={styleOpen && picked?.styles && styleDraft ? (
          <HtmlStyleInspectorBody
            tagName={picked.tagName}
            baseStyles={picked.styles}
            draft={styleDraft}
            onChange={(next) => {
              setStyleDraft(next)
              sendStyleToWebview(picked.selector, next)
            }}
            onReset={() => {
              const base = { ...picked.styles! }
              setStyleDraft(base)
              sendStyleToWebview(picked.selector, null)
            }}
          />
        ) : undefined}
        onClearAnchor={() => {
          if (picked?.selector) sendStyleToWebview(picked.selector, null)
          setPicked(null)
          setStyleOpen(false)
          setStyleDraft(null)
        }}
        onAddToQueue={(comment) => {
          if (!picked) return
          const resolvedComment = comment.trim() || '调整元素样式'
          addWorkspaceAnnotation({
            filePath: address,
            anchorLabel: picked.selector,
            selector: picked.selector,
            tagName: picked.tagName,
            excerpt: picked.textSnippet || `<${picked.tagName}>`,
            comment: resolvedComment,
            baseStyles: picked.styles,
            styleDraft: pickedStyleDiffs.length > 0 && styleDraft ? styleDraft : undefined,
            formattedText: formatHtmlElementAnnotation({
              filePath: address,
              element: picked,
              comment: resolvedComment,
              styleDiffs: pickedStyleDiffs,
            }),
          })
        }}
        onSubmit={(comment) => {
          if (!picked) return
          const resolvedComment = comment.trim() || '调整元素样式'
          onTakeToChat({
            text: formatHtmlElementAnnotation({
              filePath: address,
              element: picked,
              comment: resolvedComment,
              styleDiffs: pickedStyleDiffs,
            }),
          })
        }}
      />
    )}
  </div>
}
