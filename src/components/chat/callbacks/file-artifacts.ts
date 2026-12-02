import type { ToolCallbackItem } from './types'

export type FileArtifactKind =
  | 'html'
  | 'markdown'
  | 'image'
  | 'spreadsheet'
  | 'document'
  | 'pdf'
  | 'presentation'
  | 'code'
  | 'file'

export interface WrittenFileArtifact {
  rawPath: string
  resolvedPath: string
  fileName: string
  kind: FileArtifactKind
  kindLabel: string
  toolName: string
}

const FILE_WRITE_TOOLS = new Set([
  'file_write',
  'file_edit',
  'write_file',
  'edit_file',
  'spreadsheet_write',
  'docx_write',
  'pptx_write',
  'pdf_write',
])

const INLINE_FILE_EXTENSIONS = new Set([
  'html', 'htm', 'svg',
  'md', 'markdown', 'txt',
  'json', 'yaml', 'yml', 'toml',
  'csv', 'xlsx', 'xls',
  'docx', 'pdf', 'pptx',
  'png', 'jpg', 'jpeg', 'webp', 'gif',
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'css', 'scss', 'sql', 'sh',
])

function stripWrappingQuotes(raw: string): string {
  const trimmed = raw.trim()
  if (
    (trimmed.startsWith('`') && trimmed.endsWith('`'))
    || (trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

function isAbsolutePath(value: string): boolean {
  return /^[A-Za-z]:[/\\]/.test(value) || value.startsWith('\\\\') || value.startsWith('/')
}

function fileBasename(filePath: string): string {
  return filePath.split(/[/\\]/).filter(Boolean).pop() || filePath
}

function fileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  if (dot <= 0 || dot === fileName.length - 1) return ''
  return fileName.slice(dot + 1).toLowerCase()
}

function classifyFileKind(fileName: string): { kind: FileArtifactKind; kindLabel: string } {
  const ext = fileExtension(fileName)
  switch (ext) {
    case 'html':
    case 'htm':
      return { kind: 'html', kindLabel: 'HTML' }
    case 'md':
    case 'markdown':
      return { kind: 'markdown', kindLabel: 'Markdown' }
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'webp':
    case 'gif':
    case 'svg':
      return { kind: 'image', kindLabel: '图片' }
    case 'xlsx':
    case 'xls':
    case 'csv':
      return { kind: 'spreadsheet', kindLabel: '表格' }
    case 'docx':
      return { kind: 'document', kindLabel: '文档' }
    case 'pdf':
      return { kind: 'pdf', kindLabel: 'PDF' }
    case 'pptx':
      return { kind: 'presentation', kindLabel: '演示文稿' }
    case 'ts':
    case 'tsx':
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
    case 'py':
    case 'json':
    case 'css':
    case 'scss':
    case 'yaml':
    case 'yml':
    case 'sql':
    case 'sh':
      return { kind: 'code', kindLabel: '代码' }
    default:
      return { kind: 'file', kindLabel: '文件' }
  }
}

/** 将工具参数、file:// 链接或工作区相对路径规范化为可直接传给 WorkspaceFilesPanel 的文件路径。 */
export function resolveWorkspaceFilePath(rawPath: string, projectPath?: string | null): string | null {
  let cleaned = stripWrappingQuotes(rawPath)
  if (!cleaned) return null

  if (/^file:\/\//i.test(cleaned)) {
    try {
      const url = new URL(cleaned)
      let pathname = decodeURIComponent(url.pathname)
      if (/^\/[A-Za-z]:\//.test(pathname)) {
        pathname = pathname.slice(1)
      }
      cleaned = pathname
    } catch {
      cleaned = cleaned.replace(/^file:\/\/\/?/i, '')
    }
  }

  cleaned = cleaned.replace(/#L\d+(?:-L?\d+)?$/i, '')
  if (!cleaned) return null

  if (isAbsolutePath(cleaned)) {
    return cleaned
  }

  const normalizedRel = cleaned.replace(/^\.[\\/]+/, '')
  if (!normalizedRel) return null
  if (!projectPath?.trim()) return normalizedRel

  const base = projectPath.trim().replace(/[\\/]+$/, '')
  const sep = base.includes('\\') && !base.includes('/') ? '\\' : '/'
  return `${base}${sep}${normalizedRel.replace(/[/\\]+/g, sep)}`
}

/** 从一轮助手工具调用中提取已完成且可预览的文件产物（按路径去重，保留最后一次写入）。 */
export function extractWrittenFileArtifacts(
  tools: readonly ToolCallbackItem[],
  projectPath?: string | null,
): WrittenFileArtifact[] {
  const byKey = new Map<string, WrittenFileArtifact>()
  const order: string[] = []

  for (const tool of tools) {
    if (tool.status !== 'done') continue
    if (!FILE_WRITE_TOOLS.has(tool.name)) continue
    const candidate = tool.args.path ?? tool.args.filePath ?? tool.args.outputPath
    if (typeof candidate !== 'string' || !candidate.trim()) continue
    const resolvedPath = resolveWorkspaceFilePath(candidate, projectPath)
    if (!resolvedPath) continue

    const key = resolvedPath.replace(/\\/g, '/').toLowerCase()
    const fileName = fileBasename(resolvedPath)
    const { kind, kindLabel } = classifyFileKind(fileName)
    const item: WrittenFileArtifact = {
      rawPath: candidate.trim(),
      resolvedPath,
      fileName,
      kind,
      kindLabel,
      toolName: tool.name,
    }
    if (!byKey.has(key)) {
      order.push(key)
    }
    byKey.set(key, item)
  }

  return order.map((key) => byKey.get(key)!).filter(Boolean)
}

/** 解析 Markdown 行内代码（如 `` `pelican-bike.html` ``）是否为可打开的工作区文件或本轮产物。 */
export function resolveInlineFileReference(
  text: string,
  opts: { artifacts?: readonly WrittenFileArtifact[]; projectPath?: string | null } = {},
): string | null {
  const cleaned = stripWrappingQuotes(text)
  if (!cleaned || /\s/.test(cleaned) || cleaned.length > 260) return null
  if (/^[a-z]+:\/\//i.test(cleaned) && !/^file:\/\//i.test(cleaned)) return null

  const normalizedInput = cleaned.replace(/\\/g, '/').toLowerCase()
  const artifacts = opts.artifacts ?? []
  for (const artifact of artifacts) {
    const matchesFileName = artifact.fileName.toLowerCase() === normalizedInput
    const matchesRaw = artifact.rawPath.replace(/\\/g, '/').toLowerCase() === normalizedInput
    const matchesResolved = artifact.resolvedPath.replace(/\\/g, '/').toLowerCase() === normalizedInput
    if (matchesFileName || matchesRaw || matchesResolved) {
      return artifact.resolvedPath
    }
  }

  const cleanNoAnchor = cleaned.replace(/#L\d+(?:-L?\d+)?$/i, '')
  const ext = fileExtension(fileBasename(cleanNoAnchor))
  if (!ext || !INLINE_FILE_EXTENSIONS.has(ext)) return null

  // 避免把 npm 包名或代码属性调用（如 process.env / foo.ts 未带路径且不在产物里时仅限常见扩展名）误当成文件：
  // 上述白名单均为明确文档/网页/源码文件后缀，但对于带前缀点或纯版本号如 v1.0 无后缀命中，可安全解析。
  return resolveWorkspaceFilePath(cleanNoAnchor, opts.projectPath)
}

/** 判断 Markdown `[label](href)` 是否指向本地/工作区文件而非外部网页或页内锚点。 */
export function resolveMarkdownHrefFile(href: string | undefined, projectPath?: string | null): string | null {
  if (!href) return null
  const trimmed = href.trim()
  if (!trimmed || trimmed.startsWith('#')) return null
  if (/^(https?|mailto|tel|javascript|data):/i.test(trimmed)) return null

  if (/^file:\/\//i.test(trimmed)) {
    return resolveWorkspaceFilePath(trimmed, projectPath)
  }

  const cleanNoAnchor = trimmed.replace(/#L\d+(?:-L?\d+)?$/i, '')
  const ext = fileExtension(fileBasename(cleanNoAnchor))
  if (!ext && !isAbsolutePath(cleanNoAnchor)) return null
  return resolveWorkspaceFilePath(cleanNoAnchor, projectPath)
}
