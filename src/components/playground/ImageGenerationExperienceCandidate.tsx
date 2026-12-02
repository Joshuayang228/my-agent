import { useState, type ChangeEvent } from 'react'
import { Check, ImagePlus, LoaderCircle, RefreshCw, X } from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { SegmentedControl } from '../foundation/SegmentedControl'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { TextField } from '../foundation/TextField'
import { mediaFrameStyle } from '../../shared/content-layout'

type CandidateState = 'empty' | 'generating' | 'success' | 'error'
type AssetTarget = '对话' | '家居' | '衣柜' | '文化角' | '足迹'

const fixtureImage = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"%3E%3Crect width="640" height="400" fill="%23dfe8e6"/%3E%3Ccircle cx="500" cy="110" r="74" fill="%23f2c8a5" opacity=".72"/%3E%3Cpath d="M0 320c110-95 205-65 292-8 102 66 189-72 348-35v123H0z" fill="%2392aaa2"/%3E%3Cpath d="M90 290h235v-98H90z" fill="%23f7f2e8"/%3E%3Cpath d="M90 192l118-88 117 88" fill="%23b16f55"/%3E%3Crect x="185" y="230" width="48" height="60" fill="%23b16f55"/%3E%3C/svg%3E'

export function ImageGenerationExperienceCandidate() {
  const [state, setState] = useState<CandidateState>('empty')
  const [target, setTarget] = useState<AssetTarget>('对话')
  const [prompt, setPrompt] = useState('窗边的茶、木桌、午后的自然光')

  const run = () => {
    setState('generating')
    window.setTimeout(() => setState('success'), 850)
  }

  return <div className="min-w-0 space-y-4" data-testid="image-generation-candidate">
    <SurfaceCard padding="md">
      <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,1fr)_minmax(240px,320px)]">
        <div className="min-w-0 space-y-3.5">
          <label className="block text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            生成意图
            <TextField
              appearance="outlined"
              multiline
              rows={3}
              value={prompt}
              onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setPrompt(event.target.value)}
              className="mt-1.5 min-h-20 w-full resize-none px-2.5 py-2 text-xs"
            />
          </label>
          <div className="space-y-1.5">
            <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>结果归属</div>
            <SegmentedControl
              ariaLabel="结果归属"
              value={target}
              onChange={(id) => setTarget(id as AssetTarget)}
              items={(['对话', '家居', '衣柜', '文化角', '足迹'] as const).map((item) => ({ id: item, label: item }))}
            />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <ActionButton variant="solid" tone="accent" size="md" className="gap-1.5" onClick={run} disabled={state === 'generating' || !prompt.trim()}>
              <ImagePlus size={14} aria-hidden="true" />
              <span>生成图片</span>
            </ActionButton>
            {state !== 'empty' && (
              <ActionButton variant="plain" size="md" className="gap-1.5" onClick={() => setState('empty')}>
                <X size={14} aria-hidden="true" />
                <span>清空</span>
              </ActionButton>
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span>{target}预览</span>
            {state === 'success' && <Badge tone="accent">已保存</Badge>}
          </div>
          <div
            className="relative w-full overflow-hidden rounded-[var(--radius-md)] border"
            style={{ ...mediaFrameStyle('card'), borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}
          >
            {state === 'empty' && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}><ImagePlus size={18} aria-hidden="true" />生成后显示在这里</div>}
            {state === 'generating' && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}><LoaderCircle size={18} className="animate-spin" aria-hidden="true" />正在生成图片</div>}
            {state === 'error' && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[11px]" style={{ color: 'var(--danger)' }}><span>图片暂时无法读取</span><ActionButton variant="plain" className="gap-1.5" onClick={() => setState('success')}><RefreshCw size={13} aria-hidden="true" />重新读取</ActionButton></div>}
            {state === 'success' && <img src={fixtureImage} alt="生成的窗边茶室样张" className="h-full w-full object-cover" />}
          </div>
          {state === 'success' && (
            <div className="flex items-center justify-between gap-2 text-[10px]" style={{ color: 'var(--text-muted)' }}>
              <span className="min-w-0 truncate">{target === '对话' ? '图片会挂在当前对话回复内' : `图片会绑定到${target}资产`}</span>
              <span className="flex shrink-0 items-center gap-1" style={{ color: 'var(--accent-fg)' }}><Check size={12} aria-hidden="true" />已保存引用</span>
            </div>
          )}
        </div>
      </div>
    </SurfaceCard>
  </div>
}
