import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MarkdownRenderer } from '../../src/components/MarkdownRenderer'
import { FileArtifactCards } from '../../src/components/chat/callbacks/FileArtifactCards'
import {
  extractWrittenFileArtifacts,
  resolveInlineFileReference,
  resolveMarkdownHrefFile,
  resolveWorkspaceFilePath,
} from '../../src/components/chat/callbacks/file-artifacts'
import type { ToolCallbackItem } from '../../src/components/chat/callbacks/types'

describe('chat file artifacts & inline clickable paths', () => {
  it('resolves Windows/POSIX absolute paths, file:// URIs, and project-relative paths', () => {
    expect(resolveWorkspaceFilePath('pelican-bike.html', 'C:\\Users\\mr\\Desktop')).toBe('C:\\Users\\mr\\Desktop\\pelican-bike.html')
    expect(resolveWorkspaceFilePath('./docs/plan.md', '/workspace/demo')).toBe('/workspace/demo/docs/plan.md')
    expect(resolveWorkspaceFilePath('file:///C:/Users/mr/Desktop/pelican-bike.html#L12', 'C:\\Other')).toBe('C:/Users/mr/Desktop/pelican-bike.html')
    expect(resolveWorkspaceFilePath('`pelican-bike.html`', '/tmp/proj')).toBe('/tmp/proj/pelican-bike.html')
  })

  it('extracts deduplicated file artifacts only from completed write/edit tool calls', () => {
    const tools: ToolCallbackItem[] = [
      { callId: '1', name: 'file_read', args: { path: 'readme.md' }, status: 'done' },
      { callId: '2', name: 'file_write', args: { path: 'pelican-bike.html' }, status: 'done' },
      { callId: '3', name: 'file_edit', args: { path: 'pelican-bike.html' }, status: 'done' },
      { callId: '4', name: 'file_write', args: { path: 'broken.html' }, status: 'error' },
      { callId: '5', name: 'spreadsheet_write', args: { filePath: 'report.xlsx' }, status: 'done' },
    ]
    const artifacts = extractWrittenFileArtifacts(tools, 'C:\\Users\\mr\\Desktop')
    expect(artifacts).toHaveLength(2)
    expect(artifacts[0]).toMatchObject({
      fileName: 'pelican-bike.html',
      resolvedPath: 'C:\\Users\\mr\\Desktop\\pelican-bike.html',
      kind: 'html',
      kindLabel: 'HTML',
      toolName: 'file_edit',
    })
    expect(artifacts[1]).toMatchObject({
      fileName: 'report.xlsx',
      kind: 'spreadsheet',
      kindLabel: '表格',
    })
  })

  it('distinguishes clickable file references from plain code identifiers and web URLs', () => {
    const artifacts = extractWrittenFileArtifacts([
      { callId: '2', name: 'file_write', args: { path: 'pelican-bike.html' }, status: 'done' },
    ], 'C:\\Users\\mr\\Desktop')

    expect(resolveInlineFileReference('pelican-bike.html', { artifacts, projectPath: 'C:\\Users\\mr\\Desktop' }))
      .toBe('C:\\Users\\mr\\Desktop\\pelican-bike.html')
    expect(resolveInlineFileReference('notes/todo.md', { projectPath: '/repo' })).toBe('/repo/notes/todo.md')
    expect(resolveInlineFileReference('BIKE', { artifacts, projectPath: '/repo' })).toBeNull()
    expect(resolveInlineFileReference('CRANK_SPEED', { artifacts, projectPath: '/repo' })).toBeNull()
    expect(resolveInlineFileReference('https://example.com/a.html', { artifacts, projectPath: '/repo' })).toBeNull()

    expect(resolveMarkdownHrefFile('file:///C:/Users/mr/Desktop/pelican-bike.html', null)).toBe('C:/Users/mr/Desktop/pelican-bike.html')
    expect(resolveMarkdownHrefFile('./pelican-bike.html', '/desk')).toBe('/desk/pelican-bike.html')
    expect(resolveMarkdownHrefFile('https://example.com', '/desk')).toBeNull()
    expect(resolveMarkdownHrefFile('#section', '/desk')).toBeNull()
  })

  it('renders FileArtifactCards and clickable inline file links in MarkdownRenderer when onOpenFile is provided', () => {
    const artifacts = extractWrittenFileArtifacts([
      { callId: '1', name: 'file_write', args: { path: 'pelican-bike.html' }, status: 'done' },
    ], '/desk')
    const cardsHtml = renderToStaticMarkup(createElement(FileArtifactCards, { artifacts, onOpenFile: vi.fn() }))
    expect(cardsHtml).toContain('data-testid="chat-file-artifacts"')
    expect(cardsHtml).toContain('pelican-bike.html')
    expect(cardsHtml).toContain('HTML')

    const mdHtml = renderToStaticMarkup(createElement(MarkdownRenderer, {
      content: '做好了，文件在：`pelican-bike.html`，核心常量是 `CRANK_SPEED`，也可以点 [这里](pelican-bike.html)。',
      onOpenFile: vi.fn(),
      projectPath: '/desk',
      knownArtifacts: artifacts,
    }))
    expect(mdHtml).toContain('data-testid="chat-inline-file-link"')
    // `pelican-bike.html` and `[这里](pelican-bike.html)` become interactive links, while `CRANK_SPEED` remains plain <code>
    expect((mdHtml.match(/data-testid="chat-inline-file-link"/g) ?? []).length).toBe(2)
    expect(mdHtml).toContain('<code')
  })
})
