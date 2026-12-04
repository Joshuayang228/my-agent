import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// 全局滚动条显隐控制：滚动或指针移至可滚动容器右侧滚动条热区时挂 data-scrolling="true"（淡入），
// 离开或停滚 750ms 后切 data-scrolling="idle"（按 --motion-slow 平滑淡出），避免移开滚动条时瞬间闪灭。
const scrollTimers = new WeakMap<Element, { idle?: number; cleanup?: number }>()

function markScrollbarActive(target: Element) {
  const prev = scrollTimers.get(target)
  if (prev?.idle !== undefined) window.clearTimeout(prev.idle)
  if (prev?.cleanup !== undefined) window.clearTimeout(prev.cleanup)

  if (target.getAttribute('data-scrolling') !== 'true') {
    target.setAttribute('data-scrolling', 'true')
  }
  const timers: { idle?: number; cleanup?: number } = {}
  timers.idle = window.setTimeout(() => {
    target.setAttribute('data-scrolling', 'idle')
    timers.cleanup = window.setTimeout(() => {
      if (target.getAttribute('data-scrolling') === 'idle') {
        target.removeAttribute('data-scrolling')
      }
      scrollTimers.delete(target)
    }, 340)
  }, 750)
  scrollTimers.set(target, timers)
}

document.addEventListener(
  'scroll',
  (event) => {
    if (event.target instanceof Element) markScrollbarActive(event.target)
  },
  { capture: true, passive: true },
)

document.addEventListener(
  'pointermove',
  (event) => {
    const target = event.target
    if (!(target instanceof HTMLElement)) return
    if (target.scrollHeight <= target.clientHeight + 1) return
    const rect = target.getBoundingClientRect()
    // 指针位于滚动容器右侧 14px 滚动条热区时保活，离开后先回落到 4px 轻态再平滑淡出
    if (event.clientX >= rect.right - 14 && event.clientX <= rect.right + 2) {
      markScrollbarActive(target)
    }
  },
  { passive: true },
)

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
