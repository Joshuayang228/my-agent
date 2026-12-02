import { RotateCcw } from 'lucide-react'
import type { ChangeEvent } from 'react'
import { IconButton } from '../../../foundation/IconButton'
import { TextField } from '../../../foundation/TextField'
import { diffHtmlInlineStyles, type HtmlInlineStyleSnapshot } from './annotation-format'

interface HtmlStyleInspectorBodyProps {
  tagName?: string
  baseStyles: HtmlInlineStyleSnapshot
  draft: HtmlInlineStyleSnapshot
  onChange: (next: HtmlInlineStyleSnapshot) => void
  onReset: () => void
}

/**
 * 背景：HTML 元素批注仅靠文字描述颜色/字体/透明度效率低，参考 Codex 在详情卡片内直接展开轻量内联样式调试区。
 * 设计意图：复用 Foundation TextField 与 IconButton 呈现 5 项核心样式（文本、文本颜色、背景、Opacity、字体），
 * 实时向预览 iframe 派发临时样式预览，保存时自动生成样式对照 diff 附在批注中，不修改源文件。
 * 关键约束：全部控件必须使用 Foundation 组件，禁止引入原生 input/button/select。
 */
export function HtmlStyleInspectorBody({
  tagName,
  baseStyles,
  draft,
  onChange,
  onReset,
}: HtmlStyleInspectorBodyProps) {
  const diffs = diffHtmlInlineStyles(baseStyles, draft)
  const updateField = (field: keyof HtmlInlineStyleSnapshot, value: string) => {
    onChange({ ...draft, [field]: value })
  }

  return (
    <div
      className="mt-2 rounded-xl border p-2.5"
      style={{
        borderColor: 'var(--border-subtle)',
        background: 'color-mix(in srgb, var(--bg-secondary) 72%, var(--card-bg))',
      }}
      data-testid="html-style-inspector"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
          &lt;{tagName || 'element'}&gt;
        </span>
        {diffs.length > 0 && (
          <IconButton
            type="button"
            label="重置样式试调"
            title="重置样式试调"
            size={24}
            style={{ color: 'var(--text-muted)' }}
            onClick={onReset}
          >
            <RotateCcw size={12} aria-hidden="true" />
          </IconButton>
        )}
      </div>

      <div className="grid grid-cols-[62px_1fr] items-center gap-x-2.5 gap-y-1.5 text-[12px]">
        <span className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
          文本
        </span>
        <TextField
          aria-label="元素文本"
          value={draft.text}
          className="h-7 rounded-lg px-2 text-[12px]"
          onChange={(e: ChangeEvent<HTMLInputElement>) => updateField('text', e.target.value)}
        />

        <span className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
          文本颜色
        </span>
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 rounded-full border"
            style={{
              background: draft.color || 'transparent',
              borderColor: 'var(--border-color)',
            }}
          />
          <TextField
            aria-label="文本颜色"
            value={draft.color}
            className="h-7 min-w-0 flex-1 rounded-lg px-2 font-mono text-[11.5px]"
            onChange={(e: ChangeEvent<HTMLInputElement>) => updateField('color', e.target.value)}
          />
        </div>

        <span className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
          背景
        </span>
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 rounded-full border"
            style={{
              background: draft.backgroundColor || 'transparent',
              borderColor: 'var(--border-color)',
            }}
          />
          <TextField
            aria-label="背景颜色"
            value={draft.backgroundColor}
            className="h-7 min-w-0 flex-1 rounded-lg px-2 font-mono text-[11.5px]"
            onChange={(e: ChangeEvent<HTMLInputElement>) => updateField('backgroundColor', e.target.value)}
          />
        </div>

        <span className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
          Opacity
        </span>
        <TextField
          aria-label="不透明度"
          value={draft.opacity}
          className="h-7 rounded-lg px-2 font-mono text-[11.5px]"
          onChange={(e: ChangeEvent<HTMLInputElement>) => updateField('opacity', e.target.value)}
        />

        <span className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
          字体
        </span>
        <TextField
          aria-label="字体"
          value={draft.fontFamily}
          className="h-7 rounded-lg px-2 text-[11.5px]"
          onChange={(e: ChangeEvent<HTMLInputElement>) => updateField('fontFamily', e.target.value)}
        />
      </div>
    </div>
  )
}
