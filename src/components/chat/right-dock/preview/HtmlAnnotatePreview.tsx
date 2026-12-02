import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'
import { ActionButton } from '../../../foundation/ActionButton'
import { IconButton } from '../../../foundation/IconButton'
import { SegmentedControl } from '../../../foundation/SegmentedControl'
import { WorkspaceSubtoolbar } from '../../../foundation/WorkspaceSubtoolbar'
import { AnnotationBar, type AnnotationAnchorRect } from './AnnotationBar'
import { CodeMirrorEditor } from './CodeMirrorEditor'
import { HtmlStyleInspectorBody } from './HtmlStyleInspectorBody'
import {
  PICKER_PINS_MESSAGE_TYPE,
  PICKER_PIN_CLICK_MESSAGE_TYPE,
  PICKER_STYLE_APPLY_MESSAGE_TYPE,
  PICKER_STYLE_RESET_MESSAGE_TYPE,
  PICKER_TOGGLE_MESSAGE_TYPE,
  buildHtmlPickerSrcDoc,
  diffHtmlInlineStyles,
  formatHtmlElementAnnotation,
  parseHtmlPickerMessage,
  type AnnotationQueueItem,
  type HtmlInlineStyleSnapshot,
  type HtmlPickedElement,
  type HtmlPickerPinItem,
} from './annotation-format'
import {
  setActiveWorkspaceAnnotationId,
  setFileAnnotateMode,
  subscribeHtmlStylePreview,
  toggleFileAnnotateMode,
  useFileAnnotateMode,
  useWorkspaceAnnotationState,
} from './annotation-store'

interface HtmlAnnotatePreviewProps {
  filePath: string
  htmlContent: string
  mtimeMs?: number
  readOnly?: boolean
  /** 默认是否开启选元素批注模式 */
  defaultPickerActive?: boolean
  onOpenExternal?: () => void
  onDirtyChange?: (dirty: boolean) => void
  onRegisterSaveHandler?: (handler: (() => Promise<{ ok: boolean; error?: string }>) | null) => void
  onSendToChat?: (text: string) => void
  onQueueAnnotation?: (item: Omit<AnnotationQueueItem, 'id' | 'createdAt'>) => void
}

/**
 * 背景：用户在右侧预览 HTML 页面时，需要直接点选页面中的某个按钮、卡片或标题并写批注发给 AI 修改，同时也希望能在源码模式直接微调并实时预览。
 * 设计意图：保留「预览 / 源码」视图切换，在 Electron 中优先通过主进程隔离的 `myagent-preview://` 协议承载页面（附带独立脚本与样式 CSP，防止 `srcDoc` 继承宿主 `script-src 'self'` 导致白屏/黑屏）；非 Electron 或超限场景回退到 `srcDoc`。
 * 关键约束：iframe 严格保持 sandbox="allow-scripts"（绝不加 allow-same-origin）；切回源码或关闭模式立即停止拾取。
 */
export function HtmlAnnotatePreview({
  filePath,
  htmlContent,
  mtimeMs,
  readOnly = false,
  defaultPickerActive = false,
  onOpenExternal,
  onDirtyChange,
  onRegisterSaveHandler,
  onSendToChat,
  onQueueAnnotation,
}: HtmlAnnotatePreviewProps) {
  const [viewMode, setViewMode] = useState<'preview' | 'source'>('preview')
  const [picked, setPicked] = useState<HtmlPickedElement | null>(null)
  const [styleOpen, setStyleOpen] = useState(false)
  const [styleDraft, setStyleDraft] = useState<HtmlInlineStyleSnapshot | null>(null)
  const [draftHtml, setDraftHtml] = useState(htmlContent)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [conflictMtime, setConflictMtime] = useState<number | null>(null)
  const [stagedPreview, setStagedPreview] = useState<{ key: string; url: string } | null>(null)
  const [fallbackSrcDoc, setFallbackSrcDoc] = useState(false)

  const iframeRef = useRef<HTMLIFrameElement>(null)
  const savedHtmlRef = useRef(htmlContent)
  const draftHtmlRef = useRef(htmlContent)
  const mtimeRef = useRef(mtimeMs)
  const savingRef = useRef(false)
  const onDirtyChangeRef = useRef(onDirtyChange)
  onDirtyChangeRef.current = onDirtyChange

  const canSave = !readOnly && typeof window !== 'undefined' && Boolean(window.electronAPI?.project.writeFile)
  const stageHtmlPreview = typeof window !== 'undefined' ? window.electronAPI?.browser?.stageHtmlPreview : undefined

  const channelToken = useMemo(
    () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `pick-${Math.random().toString(36).slice(2)}`),
    [filePath],
  )

  useEffect(() => {
    setPicked(null)
    savedHtmlRef.current = htmlContent
    draftHtmlRef.current = htmlContent
    mtimeRef.current = mtimeMs
    setDraftHtml(htmlContent)
    setDirty(false)
    setSaveError(null)
    setConflictMtime(null)
    onDirtyChangeRef.current?.(false)
  }, [filePath, htmlContent, mtimeMs])

  const performSave = useCallback(async (force = false): Promise<{ ok: boolean; error?: string }> => {
    if (!canSave) return { ok: true }
    if (draftHtmlRef.current === savedHtmlRef.current && !force) return { ok: true }
    if (savingRef.current) return { ok: false, error: '正在保存中，请稍候' }
    savingRef.current = true
    setSaving(true)
    setSaveError(null)
    setConflictMtime(null)
    try {
      const result = await window.electronAPI!.project.writeFile({
        filePath,
        content: draftHtmlRef.current,
        expectedMtimeMs: force ? undefined : mtimeRef.current,
        force,
      })
      if (!result || !result.ok) {
        const msg = result?.error || '保存失败，请重试'
        setSaveError(msg)
        if (result?.code === 'CONFLICT' && typeof result.currentMtimeMs === 'number') {
          setConflictMtime(result.currentMtimeMs)
        }
        return { ok: false, error: msg }
      }
      savedHtmlRef.current = draftHtmlRef.current
      mtimeRef.current = result.mtimeMs
      setDirty(false)
      onDirtyChangeRef.current?.(false)
      return { ok: true }
    } catch {
      const msg = '文件保存失败，可能正被其他应用占用'
      setSaveError(msg)
      return { ok: false, error: msg }
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }, [canSave, filePath])

  const performSaveRef = useRef(performSave)
  performSaveRef.current = performSave

  useEffect(() => {
    if (!canSave) return
    onRegisterSaveHandler?.(() => performSaveRef.current(false))
    return () => onRegisterSaveHandler?.(null)
  }, [canSave, onRegisterSaveHandler])

  useEffect(() => {
    if (!canSave) return
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && draftHtmlRef.current !== savedHtmlRef.current) {
        event.preventDefault()
        void performSaveRef.current(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [canSave])

  const { items: allAnnotations, pinsVisible } = useWorkspaceAnnotationState()
  const annotateMode = useFileAnnotateMode(filePath)

  // 与当前文件批注开关双向同步：点击工具栏批注开关或按 Ctrl+Shift+. 时零刷新开关 HTML 选元素
  const effectivePickerActive = viewMode === 'preview' && annotateMode

  useEffect(() => {
    if (defaultPickerActive) setFileAnnotateMode(filePath, true)
  }, [defaultPickerActive, filePath])

  useEffect(() => {
    if (viewMode !== 'preview') return
    const handleMessage = (event: MessageEvent) => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return
      const raw = event.data as Record<string, unknown> | null
      if (raw && raw.type === PICKER_PIN_CLICK_MESSAGE_TYPE && raw.token === channelToken && typeof raw.id === 'string') {
        const rawRect = raw.rect as Record<string, unknown> | undefined
        const iframeRect = iframeRef.current?.getBoundingClientRect()
        const anchorRect = (
          rawRect
          && iframeRect
          && typeof rawRect.top === 'number'
          && typeof rawRect.left === 'number'
          && typeof rawRect.width === 'number'
          && typeof rawRect.height === 'number'
        )
          ? {
              top: iframeRect.top + rawRect.top,
              left: iframeRect.left + rawRect.left,
              bottom: iframeRect.top + (typeof rawRect.bottom === 'number' ? rawRect.bottom : rawRect.top + rawRect.height),
              right: iframeRect.left + (typeof rawRect.right === 'number' ? rawRect.right : rawRect.left + rawRect.width),
              width: rawRect.width,
              height: rawRect.height,
            }
          : null
        setFileAnnotateMode(filePath, true)
        setActiveWorkspaceAnnotationId(raw.id, anchorRect)
        return
      }
      if (!effectivePickerActive) return
      const parsed = parseHtmlPickerMessage(event.data, channelToken)
      if (parsed) {
        setPicked(parsed)
        setStyleOpen(false)
        setStyleDraft(parsed.styles ?? null)
      }
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [viewMode, effectivePickerActive, channelToken, filePath])

  const sendStyleToIframe = useCallback((selector: string, draft: HtmlInlineStyleSnapshot | null) => {
    const win = iframeRef.current?.contentWindow
    if (!win || !selector) return
    if (draft) {
      win.postMessage({
        type: PICKER_STYLE_APPLY_MESSAGE_TYPE,
        token: channelToken,
        selector,
        styles: draft,
      }, '*')
    } else {
      win.postMessage({
        type: PICKER_STYLE_RESET_MESSAGE_TYPE,
        token: channelToken,
        selector,
      }, '*')
    }
  }, [channelToken])

  useEffect(() => {
    if (viewMode !== 'preview') return
    return subscribeHtmlStylePreview((event) => {
      if (event.filePath !== filePath) return
      sendStyleToIframe(event.selector, event.draft)
    })
  }, [filePath, viewMode, sendStyleToIframe])

  const srcDoc = useMemo(
    () => buildHtmlPickerSrcDoc(draftHtml, false, channelToken, { standby: true }),
    [draftHtml, channelToken],
  )

  const pickedAnchorRect = useMemo<AnnotationAnchorRect | null>(() => {
    if (!picked?.rect || picked.rect.top === undefined || picked.rect.left === undefined) return null
    const iframeRect = iframeRef.current?.getBoundingClientRect()
    if (!iframeRect) return null
    const top = iframeRect.top + picked.rect.top
    const left = iframeRect.left + picked.rect.left
    return {
      top,
      left,
      bottom: iframeRect.top + (picked.rect.bottom ?? (picked.rect.top + picked.rect.height)),
      right: iframeRect.left + (picked.rect.right ?? (picked.rect.left + picked.rect.width)),
      width: picked.rect.width,
      height: picked.rect.height,
    }
  }, [picked])

  const htmlPins = useMemo<HtmlPickerPinItem[]>(() => {
    const list: HtmlPickerPinItem[] = []
    allAnnotations.forEach((item, idx) => {
      if (item.filePath === filePath && item.selector) {
        list.push({
          id: item.id,
          num: idx + 1,
          selector: item.selector,
          comment: item.comment,
        })
      }
    })
    return list
  }, [allAnnotations, filePath])

  const syncPickerMode = useCallback(() => {
    const win = iframeRef.current?.contentWindow
    if (!win) return
    win.postMessage({
      type: PICKER_TOGGLE_MESSAGE_TYPE,
      token: channelToken,
      active: effectivePickerActive,
    }, '*')
    win.postMessage({
      type: PICKER_PINS_MESSAGE_TYPE,
      token: channelToken,
      pins: htmlPins,
      visible: effectivePickerActive && pinsVisible,
    }, '*')
  }, [channelToken, effectivePickerActive, htmlPins, pinsVisible])

  useEffect(() => {
    if (viewMode !== 'preview') return
    syncPickerMode()
  }, [viewMode, syncPickerMode])

  useEffect(() => {
    if (viewMode !== 'preview' || !stageHtmlPreview) {
      setFallbackSrcDoc(false)
      return
    }
    let cancelled = false
    setFallbackSrcDoc(false)
    void stageHtmlPreview(srcDoc).then((res) => {
      if (cancelled) return
      if (res && res.ok) {
        setStagedPreview({ key: srcDoc, url: res.url })
      } else {
        setFallbackSrcDoc(true)
      }
    }).catch(() => {
      if (!cancelled) setFallbackSrcDoc(true)
    })
    return () => {
      cancelled = true
    }
  }, [viewMode, srcDoc, stageHtmlPreview])

  const stagedUrl = stageHtmlPreview && stagedPreview?.key === srcDoc ? stagedPreview.url : null
  const useSrcDocFallback = !stageHtmlPreview || fallbackSrcDoc

  return (
    <div className="relative flex h-full min-h-0 flex-col" data-testid="html-annotate-preview">
      <WorkspaceSubtoolbar
        leading={
          <SegmentedControl
            ariaLabel="HTML 视图切换"
            value={viewMode}
            onChange={(id) => {
              const next = id as 'preview' | 'source'
              setViewMode(next)
              if (next === 'source') setPicked(null)
            }}
            items={[
              { id: 'preview', label: '预览' },
              { id: 'source', label: '源码' },
            ]}
          />
        }
        annotateAction={viewMode === 'preview' && (onSendToChat || onQueueAnnotation)
          ? {
              active: effectivePickerActive,
              onToggle: () => toggleFileAnnotateMode(filePath),
            }
          : undefined}
        saveAction={canSave ? { dirty, saving, onSave: () => { void performSave(false) } } : undefined}
        onOpenExternal={onOpenExternal}
      />

      {viewMode === 'preview' ? (
        <div className="workspace-surface-stage min-h-0 flex-1 overflow-hidden px-3 pb-3 pt-1.5">
          <div className="workspace-surface-paper h-full overflow-hidden rounded-[var(--radius-card)] border">
            {useSrcDocFallback ? (
              <iframe
                ref={iframeRef}
                title={filePath}
                sandbox="allow-scripts"
                srcDoc={srcDoc}
                onLoad={syncPickerMode}
                className="h-full min-h-[220px] w-full border-0 bg-white"
                data-testid="html-annotate-iframe"
              />
            ) : stagedUrl ? (
              <iframe
                key={stagedUrl}
                ref={iframeRef}
                title={filePath}
                sandbox="allow-scripts"
                src={stagedUrl}
                onLoad={syncPickerMode}
                className="h-full min-h-[220px] w-full border-0 bg-white"
                data-testid="html-annotate-iframe"
              />
            ) : (
              <div className="h-full min-h-[220px] w-full bg-white" />
            )}
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-hidden">
          <CodeMirrorEditor
            filePath={filePath}
            content={draftHtml}
            languageHint="html"
            readOnly={readOnly}
            embedded
            onSendToChat={onSendToChat}
            onQueueAnnotation={onQueueAnnotation}
            onChange={(next) => {
              draftHtmlRef.current = next
              setDraftHtml(next)
              const nextDirty = next !== savedHtmlRef.current
              setDirty(nextDirty)
              onDirtyChangeRef.current?.(nextDirty)
            }}
          />
        </div>
      )}

      {saveError && (
        <div
          className="flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2 text-[11px]"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--danger)' }}
          role="alert"
        >
          <span className="min-w-0 flex-1 truncate">{saveError}</span>
          <div className="flex shrink-0 items-center gap-1">
            {conflictMtime !== null && (
              <ActionButton size="sm" tone="danger" onClick={() => { void performSave(true) }}>
                强制覆盖
              </ActionButton>
            )}
            <IconButton label="关闭保存错误" size={24} onClick={() => setSaveError(null)}>
              <X size={12} />
            </IconButton>
          </div>
        </div>
      )}

      {viewMode === 'preview' && (onSendToChat || onQueueAnnotation) && (() => {
        const pickedStyleDiffs = picked?.styles && styleDraft
          ? diffHtmlInlineStyles(picked.styles, styleDraft)
          : []
        return (
          <AnnotationBar
            testId="html-annotation-bar"
            filePath={filePath}
            anchorLabel={picked ? picked.selector : null}
            anchorRect={pickedAnchorRect}
            excerpt={picked ? (picked.textSnippet || `<${picked.tagName}>`) : undefined}
            emptyHint={effectivePickerActive ? '请在上方页面中点击任意元素以锁定批注目标' : '点击上方批注图标（Ctrl+Shift+.）后，即可点选页面任意元素'}
            placeholder="例如：把这个按钮改成次要样式并减小上下边距…"
            allowEmptyComment={pickedStyleDiffs.length > 0}
            leadingAction={picked?.styles ? (
              <IconButton
                type="button"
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
                  sendStyleToIframe(picked.selector, next)
                }}
                onReset={() => {
                  const base = { ...picked.styles! }
                  setStyleDraft(base)
                  sendStyleToIframe(picked.selector, null)
                }}
              />
            ) : undefined}
            onClearAnchor={() => {
              if (picked?.selector) sendStyleToIframe(picked.selector, null)
              setPicked(null)
              setStyleOpen(false)
              setStyleDraft(null)
            }}
            onAddToQueue={onQueueAnnotation ? (comment) => {
              if (!picked) return
              const resolvedComment = comment.trim() || '调整元素样式'
              onQueueAnnotation({
                filePath,
                anchorLabel: picked.selector,
                selector: picked.selector,
                tagName: picked.tagName,
                excerpt: picked.textSnippet || `<${picked.tagName}>`,
                comment: resolvedComment,
                baseStyles: picked.styles,
                styleDraft: pickedStyleDiffs.length > 0 && styleDraft ? styleDraft : undefined,
                formattedText: formatHtmlElementAnnotation({
                  filePath,
                  element: picked,
                  comment: resolvedComment,
                  styleDiffs: pickedStyleDiffs,
                }),
              })
            } : undefined}
            onSubmit={(comment) => {
              if (!picked) return
              const resolvedComment = comment.trim() || '调整元素样式'
              onSendToChat?.(formatHtmlElementAnnotation({
                filePath,
                element: picked,
                comment: resolvedComment,
                styleDiffs: pickedStyleDiffs,
              }))
            }}
          />
        )
      })()}
    </div>
  )
}
