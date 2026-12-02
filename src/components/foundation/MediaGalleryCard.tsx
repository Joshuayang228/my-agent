import type { MouseEventHandler, ReactNode } from 'react'
import { SurfaceCard } from './SurfaceCard'

export interface MediaGalleryCardProps {
  as?: 'article' | 'button'
  interactive?: boolean
  media: ReactNode
  children: ReactNode
  onClick?: MouseEventHandler<HTMLElement>
  className?: string
  bodyClassName?: string
  'aria-label'?: string
  'data-testid'?: string
}

/**
 * 统一媒体画廊卡片（Foundation 原语）。
 *
 * 背景：礼物、文化角、家居物件与足迹列表此前各自手写媒体容器或裸图排版，卡片外框、圆角、内边距与悬停反馈不统一。
 * 设计意图：基于 `SurfaceCard` 收口「上方固定比例媒体 + 下方紧凑文本区」的陈列结构，尺寸配合 `LAYOUT_CLASSES.cardGrid` / `portraitGrid` 统一锁定。
 * 关键约束：不包含任何业务字段与 IPC；按钮态整体可点击，文章态把内部 `ActionButton` 聚焦触发器留在卡片体内。
 */
export function MediaGalleryCard({
  as = 'article',
  interactive = as === 'button',
  media,
  children,
  onClick,
  className = '',
  bodyClassName = '',
  'aria-label': ariaLabel,
  'data-testid': testId,
}: MediaGalleryCardProps) {
  return (
    <SurfaceCard
      as={as}
      padding="none"
      interactive={interactive}
      onClick={onClick}
      aria-label={ariaLabel}
      data-testid={testId}
      className={`flex h-full flex-col ${className}`.trim()}
    >
      {media}
      <div className={`flex flex-1 flex-col gap-1.5 p-3 ${bodyClassName}`.trim()}>
        {children}
      </div>
    </SurfaceCard>
  )
}

export interface MediaSceneBannerProps {
  media: ReactNode
  children?: ReactNode
  className?: string
  'data-testid'?: string
}

/**
 * 统一场景头卡（Foundation 原语）。
 *
 * 背景：房间或足迹场景图此前以 560px 全宽单列竖堆在列表顶部，挤压首屏内容并造成右侧大面积留白。
 * 设计意图：采用「左图（桌面固定 300px 宽 16/9）+ 右文」横向头卡承载场景图、描述与编辑动作，把首屏空间还给下方物件陈列网格。
 * 关键约束：保持媒体容器尺寸稳定，窄屏自动堆叠为上下排布。
 */
export function MediaSceneBanner({
  media,
  children,
  className = '',
  'data-testid': testId,
}: MediaSceneBannerProps) {
  return (
    <SurfaceCard
      as="div"
      padding="sm"
      data-testid={testId}
      className={`flex flex-col gap-3 sm:flex-row sm:items-start ${className}`.trim()}
    >
      <div className="w-full shrink-0 sm:w-[300px]">
        {media}
      </div>
      {children && (
        <div className="min-w-0 flex-1 space-y-2">
          {children}
        </div>
      )}
    </SurfaceCard>
  )
}
