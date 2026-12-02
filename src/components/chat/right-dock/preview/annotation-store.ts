import { useSyncExternalStore } from 'react'
import { diffHtmlInlineStyles, type AnnotationQueueItem, type HtmlInlineStyleSnapshot } from './annotation-format'

type Listener = () => void

export interface WorkspaceAnnotationAnchorRect {
  top: number
  left: number
  bottom: number
  right: number
  width: number
  height: number
}

interface AnnotationStoreState {
  items: AnnotationQueueItem[]
  pinsVisible: boolean
  activeAnnotationId: string | null
  activeAnnotationAnchorRect: WorkspaceAnnotationAnchorRect | null
  annotateModesByFile: Record<string, boolean>
}

let state: AnnotationStoreState = {
  items: [],
  pinsVisible: true,
  activeAnnotationId: null,
  activeAnnotationAnchorRect: null,
  annotateModesByFile: {},
}

let nextSeq = 1
const listeners = new Set<Listener>()
const insertRefListeners = new Set<(refToken: string) => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): AnnotationStoreState {
  return state
}

/**
 * 背景：右侧预览区的编号批注需要同时驱动三个视图——HTML 页面内蓝色编号图钉、右侧底部 Codex 悬浮胶囊条、
 * 以及左侧 Chat 输入框顶部的 `N 条注释` 芯片——且需要避免穿透多层无关的顶部 Dock 组件导致并发改动冲突。
 * 设计意图：基于 React 18 原生 useSyncExternalStore 提供零依赖轻量共享状态源，保证增删改清与图钉显隐实时同步。
 * 关键约束：所有写操作均返回不可变新引用；仅承载当前工作区内存态批注，不直接写盘或触发 IPC。
 */
export function useWorkspaceAnnotations(): AnnotationQueueItem[] {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot).items
}

export function useWorkspaceAnnotationState(): AnnotationStoreState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export function getFileAnnotateMode(filePath?: string | null): boolean {
  return Boolean(filePath && state.annotateModesByFile[filePath])
}

export function useFileAnnotateMode(filePath?: string | null): boolean {
  const { annotateModesByFile } = useWorkspaceAnnotationState()
  return Boolean(filePath && annotateModesByFile[filePath])
}

export function getWorkspaceAnnotations(): AnnotationQueueItem[] {
  return state.items
}

export function addWorkspaceAnnotation(
  item: Omit<AnnotationQueueItem, 'id' | 'createdAt'>,
): AnnotationQueueItem {
  const created: AnnotationQueueItem = {
    ...item,
    id: `wf-ann-${nextSeq++}`,
    createdAt: Date.now(),
  }
  state = {
    ...state,
    items: [...state.items, created],
  }
  emit()
  return created
}

export function updateWorkspaceAnnotation(
  id: string,
  comment: string,
  styleDraft?: HtmlInlineStyleSnapshot,
): void {
  const trimmed = comment.trim()
  let changed = false
  const nextItems = state.items.map((item) => {
    if (item.id !== id) return item
    const resolvedComment = trimmed || item.comment
    if (!resolvedComment && !styleDraft) return item
    changed = true
    const nextStyleDraft = styleDraft !== undefined ? styleDraft : item.styleDraft
    const nextDiffs = item.baseStyles && nextStyleDraft
      ? diffHtmlInlineStyles(item.baseStyles, nextStyleDraft)
      : []

    let nextFormatted = item.formattedText.replace(
      /\n\n参考样式调整：\n(?:- [^\n]*\n?)*/g,
      '',
    )
    const styleSection = nextDiffs.length > 0
      ? `\n\n参考样式调整：\n${nextDiffs.map((d) => `- ${d.label}：\`${d.before}\` → \`${d.after}\``).join('\n')}`
      : ''

    if (/(修改\/)?(批注说明|修改要求)：[\s\S]*$/.test(nextFormatted)) {
      nextFormatted = nextFormatted.replace(
        /((?:修改\/)?(?:批注说明|修改要求))：[\s\S]*$/,
        `${styleSection ? `${styleSection.slice(2)}\n\n` : ''}$1：${resolvedComment}`,
      )
    } else {
      nextFormatted = `${nextFormatted}${styleSection}\n\n补充说明：${resolvedComment}`
    }

    return {
      ...item,
      comment: resolvedComment,
      styleDraft: nextDiffs.length > 0 ? nextStyleDraft : undefined,
      formattedText: nextFormatted,
    }
  })
  if (!changed) return
  state = { ...state, items: nextItems }
  emit()
}

export function removeWorkspaceAnnotation(id: string): void {
  const nextItems = state.items.filter((item) => item.id !== id)
  if (nextItems.length === state.items.length) return
  const clearedActive = state.activeAnnotationId === id
  state = {
    ...state,
    items: nextItems,
    activeAnnotationId: clearedActive ? null : state.activeAnnotationId,
    activeAnnotationAnchorRect: clearedActive ? null : state.activeAnnotationAnchorRect,
  }
  emit()
}

export function clearWorkspaceAnnotations(): void {
  if (state.items.length === 0 && state.activeAnnotationId === null && state.activeAnnotationAnchorRect === null) return
  state = {
    ...state,
    items: [],
    activeAnnotationId: null,
    activeAnnotationAnchorRect: null,
  }
  emit()
}

export function toggleWorkspacePinsVisible(): void {
  state = { ...state, pinsVisible: !state.pinsVisible }
  emit()
}

export function setFileAnnotateMode(filePath: string, active: boolean): void {
  if (!filePath) return
  const current = Boolean(state.annotateModesByFile[filePath])
  if (current === active) return
  if (active) {
    state = {
      ...state,
      annotateModesByFile: {
        ...state.annotateModesByFile,
        [filePath]: true,
      },
    }
  } else {
    const { [filePath]: _removed, ...rest } = state.annotateModesByFile
    state = {
      ...state,
      annotateModesByFile: rest,
    }
  }
  emit()
}

export function toggleFileAnnotateMode(filePath: string): void {
  if (!filePath) return
  setFileAnnotateMode(filePath, !getFileAnnotateMode(filePath))
}

export function clearFileAnnotateMode(filePath: string): void {
  setFileAnnotateMode(filePath, false)
}

export function clearAllFileAnnotateModes(): void {
  if (Object.keys(state.annotateModesByFile).length === 0) return
  state = { ...state, annotateModesByFile: {} }
  emit()
}

export function getActiveWorkspaceAnnotationAnchorRect(): WorkspaceAnnotationAnchorRect | null {
  return state.activeAnnotationAnchorRect
}

export function setActiveWorkspaceAnnotationId(
  id: string | null,
  anchorRect?: WorkspaceAnnotationAnchorRect | null,
): void {
  const nextAnchor = id ? (anchorRect ?? null) : null
  if (state.activeAnnotationId === id && state.activeAnnotationAnchorRect === nextAnchor) return
  state = { ...state, activeAnnotationId: id, activeAnnotationAnchorRect: nextAnchor }
  emit()
}

/** 请求在左侧 Chat 输入框插入编号引用（如 `[#1]`），用于自由组合多条注释提问。 */
export function requestInsertAnnotationRef(num: number): void {
  const token = `[#${num}]`
  for (const listener of insertRefListeners) listener(token)
}

export interface HtmlStylePreviewEvent {
  filePath: string
  selector: string
  draft: HtmlInlineStyleSnapshot | null
}

const stylePreviewListeners = new Set<(event: HtmlStylePreviewEvent) => void>()

/** 派发 HTML 元素样式试调实时预览，由 HtmlAnnotatePreview 转发至对应沙箱 iframe。 */
export function emitHtmlStylePreview(event: HtmlStylePreviewEvent): void {
  for (const listener of stylePreviewListeners) listener(event)
}

export function subscribeHtmlStylePreview(listener: (event: HtmlStylePreviewEvent) => void): () => void {
  stylePreviewListeners.add(listener)
  return () => {
    stylePreviewListeners.delete(listener)
  }
}

export function subscribeInsertAnnotationRef(listener: (refToken: string) => void): () => void {
  insertRefListeners.add(listener)
  return () => {
    insertRefListeners.delete(listener)
  }
}
