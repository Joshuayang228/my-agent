(function () {
  var PALETTES = {
    'porcelain-blue': {
      bg: '#edf3f6',
      text: '#182a33',
      accent: '#216f8b',
      markFill: 'rgba(33, 111, 139, 0.08)',
      track: 'rgba(24, 42, 51, 0.10)',
    },
    'yao-stone': {
      bg: '#111318',
      text: '#f1eee8',
      accent: '#c6a878',
      markFill: 'rgba(198, 168, 120, 0.10)',
      track: 'rgba(241, 238, 232, 0.12)',
    },
    'song-smoke': {
      bg: '#f2f5f1',
      text: '#24332d',
      accent: '#317b66',
      markFill: 'rgba(49, 123, 102, 0.08)',
      track: 'rgba(36, 51, 45, 0.10)',
    },
    'deep-plum': {
      bg: '#201922',
      text: '#f4edf4',
      accent: '#c26b8e',
      markFill: 'rgba(194, 107, 142, 0.11)',
      track: 'rgba(244, 237, 244, 0.12)',
    },
  }

  try {
    var savedTheme = localStorage.getItem('theme') || ''
    var theme = Object.prototype.hasOwnProperty.call(PALETTES, savedTheme) ? savedTheme : 'yao-stone'
    var palette = PALETTES[theme]
    var rootStyle = document.documentElement.style
    document.documentElement.dataset.theme = theme
    rootStyle.setProperty('--splash-bg', palette.bg)
    rootStyle.setProperty('--splash-text', palette.text)
    rootStyle.setProperty('--splash-accent', palette.accent)
    rootStyle.setProperty('--splash-mark-fill', palette.markFill)
    rootStyle.setProperty('--splash-track', palette.track)
  } catch {
    document.documentElement.dataset.theme = 'yao-stone'
  }

  function init() {
    var splash = document.getElementById('startup-splash')
    var root = document.getElementById('root')
    if (!splash || !root) return

    var slowTimer = window.setTimeout(function () {
      if (splash.isConnected && !splash.classList.contains('is-hidden')) {
        splash.classList.add('is-slow')
      }
    }, 600)

    var hide = function () {
      window.clearTimeout(slowTimer)
      if (!splash.isConnected) return
      splash.classList.add('is-hidden')
      window.setTimeout(function () {
        splash.remove()
      }, 240)
    }

    if (root.childElementCount > 0) {
      window.requestAnimationFrame(hide)
      return
    }

    var observer = new MutationObserver(function () {
      if (root.childElementCount === 0) return
      observer.disconnect()
      window.requestAnimationFrame(hide)
    })
    observer.observe(root, { childList: true })
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }
})()
