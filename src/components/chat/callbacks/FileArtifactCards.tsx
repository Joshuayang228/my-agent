import { useEffect, useState } from 'react'
import { ArrowUpRight, FileCode2, FileSpreadsheet, FileText, Globe, Image as ImageIcon } from 'lucide-react'
import { ImagePreviewImage } from '../../foundation/ImagePreviewImage'
import { SurfaceCard } from '../../foundation/SurfaceCard'
import type { WrittenFileArtifact } from './file-artifacts'

function ArtifactIcon({ kind }: { kind: WrittenFileArtifact['kind'] }) {
  switch (kind) {
    case 'html':
      return <Globe size={14} className="shrink-0" style={{ color: 'var(--accent-fg)' }} />
    case 'spreadsheet':
      return <FileSpreadsheet size={14} className="shrink-0" style={{ color: 'var(--accent-fg)' }} />
    case 'image':
      return <ImageIcon size={14} className="shrink-0" style={{ color: 'var(--accent-fg)' }} />
    case 'code':
      return <FileCode2 size={14} className="shrink-0" style={{ color: 'var(--text-secondary)' }} />
    default:
      return <FileText size={14} className="shrink-0" style={{ color: 'var(--text-secondary)' }} />
  }
}

function ArtifactCardPill({
  artifact,
  onOpenFile,
}: {
  artifact: WrittenFileArtifact
  onOpenFile?: (filePath: string) => void
}) {
  return (
    <SurfaceCard
      as={onOpenFile ? 'button' : 'div'}
      padding="none"
      interactive={Boolean(onOpenFile)}
      onClick={onOpenFile ? () => onOpenFile(artifact.resolvedPath) : undefined}
      aria-label={onOpenFile ? `在右侧打开 ${artifact.fileName}` : artifact.fileName}
      data-testid="chat-file-artifact-card"
      className={`group/artifact !rounded-[var(--radius-card)] border-[color-mix(in_srgb,var(--border-color)_55%,transparent)] bg-[color-mix(in_srgb,var(--card-bg)_56%,transparent)] px-3 py-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] backdrop-blur-md transition hover:border-[var(--border-color)] hover:!bg-[color-mix(in_srgb,var(--card-bg)_78%,transparent)] ${onOpenFile ? 'cursor-pointer' : ''}`}
      style={{
        background: undefined,
        borderColor: undefined,
      }}
    >
      <span className="flex items-center gap-2">
        <ArtifactIcon kind={artifact.kind} />
        <span className="max-w-[220px] truncate text-[12.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
          {artifact.fileName}
        </span>
        <span className="shrink-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          {artifact.kindLabel}
        </span>
        {onOpenFile && (
          <ArrowUpRight
            size={13}
            className="shrink-0 transition-transform group-hover/artifact:translate-x-0.5 group-hover/artifact:-translate-y-0.5"
            style={{ color: 'var(--text-muted)' }}
            aria-hidden="true"
          />
        )}
      </span>
    </SurfaceCard>
  )
}

function InlineImageArtifact({
  artifact,
  onOpenFile,
}: {
  artifact: WrittenFileArtifact
  onOpenFile?: (filePath: string) => void
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const readFile = typeof window !== 'undefined' ? window.electronAPI?.project?.readFile : undefined
    if (!readFile) return
    setDataUrl(null)
    void readFile(artifact.resolvedPath)
      .then((res) => {
        if (cancelled) return
        if (res?.kind === 'image' && res.dataUrl) {
          setDataUrl(res.dataUrl)
        }
      })
      .catch(() => {
        // 读取失败时回退到单行文件卡片，不阻塞消息流渲染
      })
    return () => {
      cancelled = true
    }
  }, [artifact.resolvedPath])

  if (!dataUrl) {
    return <ArtifactCardPill artifact={artifact} onOpenFile={onOpenFile} />
  }

  return (
    <div data-testid="chat-file-artifact-image" className="max-w-full">
      <ImagePreviewImage
        src={dataUrl}
        alt={artifact.fileName}
        className="max-h-64 max-w-full rounded-[var(--radius-card)] border object-contain"
        buttonClassName="max-w-full"
        style={{ borderColor: 'color-mix(in srgb, var(--border-color) 55%, transparent)' }}
      />
    </div>
  )
}

/**
 * 背景：AI 写出的 `.html` / `.md` / `.xlsx` 等文件产物此前只藏在「已完成 N 步处理」折叠条里，Chat 流内既看不见也点不开。
 * 设计意图：图片类产物直接复用 Foundation `ImagePreviewImage` 在 Chat 内联渲染（支持点击放大）；其余产物复用 `SurfaceCard` 半透明单行条并在右侧工作区预览。
 * 关键约束：纯展示与触发，不套灰框、不加说明书式废话；不绕过 `project.readFile` 与 `ChatRightDock` 状态管理。
 */
export function FileArtifactCards({
  artifacts,
  onOpenFile,
  className = '',
}: {
  artifacts: readonly WrittenFileArtifact[]
  onOpenFile?: (filePath: string) => void
  className?: string
}) {
  const imageArtifacts = artifacts.filter((artifact) => artifact.kind === 'image')
  const fileCards = artifacts.filter((artifact) => artifact.kind !== 'image')
  if (imageArtifacts.length === 0 && (fileCards.length === 0 || !onOpenFile)) return null

  return (
    <div className={`flex flex-col gap-2 ${className}`} data-testid="chat-file-artifacts">
      {imageArtifacts.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {imageArtifacts.map((artifact) => (
            <InlineImageArtifact key={artifact.resolvedPath} artifact={artifact} onOpenFile={onOpenFile} />
          ))}
        </div>
      )}
      {fileCards.length > 0 && onOpenFile && (
        <div className="flex flex-wrap gap-1.5">
          {fileCards.map((artifact) => (
            <ArtifactCardPill key={artifact.resolvedPath} artifact={artifact} onOpenFile={onOpenFile} />
          ))}
        </div>
      )}
    </div>
  )
}
