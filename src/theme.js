/** Read computed colors, rather than copying skin CSS or touching website preferences. */
export function readHostTheme(document) {
  const view = document.defaultView
  const probe = document.createElement('span')
  Object.assign(probe.style, { position: 'fixed', visibility: 'hidden', pointerEvents: 'none' })
  document.body.appendChild(probe)
  const color = (variable, fallback) => {
    probe.style.color = `var(${variable}, ${fallback})`
    return view.getComputedStyle(probe).color
  }
  const foreground = color('--dsw-alias-label-primary', 'CanvasText')
  const parts = parseColor(foreground) || [20, 20, 20]
  const scheme = (parts[0] * .2126 + parts[1] * .7152 + parts[2] * .0722) > 150 ? 'dark' : 'light'
  const opaque = (value, fallback) => {
    const rgb = parseColor(value) || parseColor(fallback) || [20, 20, 20]
    return `rgb(${rgb.slice(0, 3).map(Math.round).join(', ')})`
  }
  const theme = {
    scheme,
    // Let Desktop composite the guest over the host's skin and wallpaper.
    background: 'transparent',
    surface: 'transparent',
    foreground: opaque(foreground, scheme === 'dark' ? 'rgb(240, 240, 240)' : 'rgb(20, 20, 20)'),
    muted: opaque(color('--dsw-alias-label-secondary', foreground), foreground),
    border: color('--dsw-alias-border-l2', scheme === 'dark' ? 'rgb(70, 70, 75)' : 'rgb(210, 210, 215)'),
    accent: color('--dsw-alias-state-business-primary', foreground),
    accentText: color('--dsw-alias-label-primary-foreground', 'Canvas'),
  }
  // Only accept browser-resolved colors in the generated guest stylesheet.
  for (const key of ['border', 'accent', 'accentText']) theme[key] = opaque(theme[key], foreground)
  probe.remove()
  return theme
}

function parseColor(value) {
  const text = value.trim()
  if (/^rgba?\(/i.test(text)) {
    const values = text.match(/[\d.]+/g)?.map(Number)
    return values?.length >= 3 && values[3] !== 0 ? values.slice(0, 3) : null
  }
  if (/^color\(srgb /i.test(text)) {
    const values = text.slice(text.indexOf(' ') + 1).match(/[\d.]+/g)?.map(Number)
    return values?.length >= 3 ? values.slice(0, 3).map(value => value * 255) : null
  }
  return null
}

export function watchHostTheme(document, onChange) {
  const view = document.defaultView
  let previous = ''
  let scheduled = false
  let stopped = false
  const update = () => {
    if (stopped) return
    scheduled = false
    const theme = readHostTheme(document)
    const fingerprint = JSON.stringify(theme)
    if (fingerprint !== previous) { previous = fingerprint; onChange(theme) }
  }
  const schedule = () => {
    if (scheduled || stopped) return
    scheduled = true
    view.queueMicrotask(update)
  }
  const observer = new view.MutationObserver(schedule)
  observer.observe(document.documentElement, { attributes: true })
  observer.observe(document.body, { attributes: true })
  observer.observe(document.head, { attributes: true, childList: true, characterData: true, subtree: true })
  const media = view.matchMedia?.('(prefers-color-scheme: dark)')
  media?.addEventListener('change', schedule)
  // Also catches CSSStyleSheet.replaceSync and CSSOM edits, which do not emit DOM mutations.
  const timer = view.setInterval(update, 1000)
  update()
  return () => { stopped = true; observer.disconnect(); media?.removeEventListener('change', schedule); view.clearInterval(timer) }
}

// Only target decorations verified on the corresponding site. Artwork, message
// attachments and arbitrary gradients must keep their original appearance.
function siteTheme(origin, scheme) {
  switch (origin) {
    case 'https://yuanbao.tencent.com':
      return {
        // The composer also has a "!bg-background-modal" utility class.
        overlays: '.t-dialog__ctx,.t-dialog__mask,[class*="login" i],.auto-search-guide-popup,[class*="downloadPCAdsWrapper"]',
        clear: ['.agent-dialogue__content--common__line', 'main[class*="aiCreationPageShell"]::before'],
        hide: ['.agent-dialogue canvas[class*="AuroraBgMotion_canvas"]'],
      }
    case 'https://www.doubao.com':
      return { overlays: '.bg-dbx-bg-mask', clear: ['[class*="greeting-text-"]::after'] }
    case 'https://www.kimi.com':
    case 'https://kimi.com':
      return {
        overlays: '.kimi-menu',
        clear: ['.input-options-tray::before', '.next-sidebar__footer::before'],
        extra: scheme === 'dark' ? [['.home-banner .single-doodle :is(img,canvas.rive-container)', 'filter:invert(1) hue-rotate(180deg)']] : [],
      }
    case 'https://gemini.google.com':
      return {
        overlays: '.cdk-overlay-container',
        hide: ['.lm-glow', '.top-gradient', '.bottom-gradient', '[data-aic-glow]'],
        extra: [['.text-input-field.simplified-input-area', 'outline:1px solid var(--aic-line)']],
      }
    case 'https://www.qianwen.com':
      return { extra: [['[role="textbox"][data-placeholder] span.pointer-events-none.select-none', 'opacity:0.85']] }
    default:
      return {}
  }
}

export function guestThemeCSS(theme, origin) {
  const root = 'html[data-dsh-aichat-themed]'
  const site = siteTheme(origin, theme.scheme)
  // A portal can reuse a node after it has been marked. Exclude the entire
  // overlay at paint time, including its backing layer and nested controls.
  const protectedAreas = [
    'dialog,[role="dialog"],[role="alertdialog"],[aria-modal="true"],[popover]',
    '[role="menu"],[role="listbox"],[role="tooltip"],[data-radix-popper-content-wrapper]',
    '.ant-modal-root,.ant-dropdown,.ant-popover,[data-aic-solid]',
    site.overlays,
  ].filter(Boolean).join(',')
  const popup = `:is(${protectedAreas})`
  const chat = `:not(${popup}, ${popup} *)`
  const rule = (selectors, style) => {
    if (!selectors?.length) return ''
    const scoped = selectors.map(selector => {
      const [element, pseudo] = selector.split('::')
      return `${root} ${element}${chat}${pseudo ? '::' + pseudo : ''}`
    })
    return `${scoped.join(', ')} { ${style} !important; }`
  }
  // Leave the document canvas on its native color scheme. Forcing a dark
  // canvas can obscure the host wallpaper even with a transparent body.
  return [
    `${root} { background-color:${theme.background} !important; --aic-line:${theme.border}; }`,
    `${root} body { background-color:${theme.background} !important; }`,
    rule(['[data-aic-bg="base"]'], `background-color:${theme.background}`),
    rule(['[data-aic-bg="surface"]'], `background-color:${theme.surface}`),
    rule(['[data-aic-fg="normal"]'], `color:${theme.foreground}`),
    rule(['[data-aic-fg="muted"]'], `color:${theme.muted}`),
    rule(['[data-aic-border]'], `border-color:${theme.border}`),
    rule(['input::placeholder', 'textarea::placeholder', '.ql-editor.ql-blank::before',
      '.is-editor-empty[data-placeholder]::before', '[role="textbox"][data-placeholder]::before'], `color:${theme.muted}`),
    rule(['input', 'textarea', '[contenteditable="true"]', '[role="textbox"]'], `caret-color:${theme.foreground}`),
    rule(site.clear, 'background:transparent'),
    rule(site.hide, 'visibility:hidden'),
    ...(site.extra || []).map(([selector, style]) => rule([selector], style)),
  ].join('\n')
}

/** Executed in a guest: inspects styles only, never text, input values, or storage. */
export function installGuestTheme(expectedOrigin, enabled = true) {
  const root = document.documentElement
  if (!enabled) {
    window.__DSH_AICHAT_THEME_V1__?.stop()
    root.removeAttribute('data-dsh-aichat-themed')
    return false
  }
  const eligible = () => location.origin === expectedOrigin
    && !/(?:^|\/)(?:(?:log|sign)[-_]?in|sign[-_]?up|auth|oauth|captcha|challenge|verify)(?:\/|$)/i.test(location.pathname)
    && !document.querySelector('#challenge-form,#challenge-running,#challenge-stage,#cf-challenge-running,.main-wrapper [id^="challenge-"]')
  const enable = () => {
    const active = eligible()
    root.toggleAttribute('data-dsh-aichat-themed', active)
    return active
  }
  if (!enable()) return false
  if (window.__DSH_AICHAT_THEME_V1__) { window.__DSH_AICHAT_THEME_V1__.refresh(); return true }
  const skipped = 'script,style,link,head,meta,svg,math,img,video,canvas,iframe,pre,code,[role="img"],[data-sitekey],[id*="captcha" i],[class*="captcha" i],[id*="challenge" i]'
  const rgba = value => {
    if (!/^rgba?\(/.test(value)) return null
    const values = value.match(/[\d.]+/g)?.map(Number)
    return values?.length >= 3 ? values : null
  }
  const neutral = values => {
    if (!values || (values[3] ?? 1) < .05) return null
    const rgb = values.slice(0, 3)
    return Math.max(...rgb) - Math.min(...rgb) <= 65 ? rgb : null
  }
  const pending = new Set()
  let scheduled = false
  let stopped = false
  const classify = element => {
    if (!(element instanceof HTMLElement) || element.closest(skipped)) return
    for (const attr of ['data-aic-bg', 'data-aic-fg', 'data-aic-border', 'data-aic-solid', 'data-aic-glow']) element.removeAttribute(attr)
    const style = getComputedStyle(element)
    // Gemini also serves a layout where the glow uses oversized masked divs.
    if (expectedOrigin === 'https://gemini.google.com' && element.tagName === 'DIV'
        && style.position === 'absolute' && style.maskImage && style.maskImage !== 'none'
        && element.offsetWidth > innerWidth && element.offsetHeight > innerHeight) {
      element.setAttribute('data-aic-glow', '')
    }
    const fill = rgba(style.backgroundColor)
    const background = neutral(fill)
    const foreground = neutral(rgba(style.color))
    const clear = style.backgroundColor === 'transparent' || (fill?.[3] ?? 1) < .05
    // Keep the original label and icon together on filled action buttons.
    if (fill && (fill[3] ?? 1) > .8 && element.matches('button,[role="button"],a')
        && (!background || (foreground && foreground[1] - background[1] > 165))) {
      element.setAttribute('data-aic-solid', '')
      return
    }
    if (background && style.backgroundImage === 'none') {
      const rect = element.getBoundingClientRect()
      const base = element === document.body || element === root || element.tagName === 'MAIN'
        || (rect.width >= innerWidth * .65 && rect.height >= innerHeight * .5)
      element.setAttribute('data-aic-bg', base ? 'base' : 'surface')
    }
    if (foreground && element !== document.body && (background || clear)) {
      element.setAttribute('data-aic-fg', 'normal')
    }
    if (style.borderTopStyle !== 'none' && neutral(rgba(style.borderTopColor))) element.setAttribute('data-aic-border', '')
  }
  const flush = () => {
    scheduled = false
    if (stopped) return
    if (!enable()) { pending.clear(); return }
    let remaining = 250
    for (const element of pending) {
      pending.delete(element)
      if (element.isConnected) classify(element)
      if (--remaining === 0) break
    }
    if (pending.size) { scheduled = true; requestAnimationFrame(flush) }
  }
  const schedule = () => { if (!scheduled) { scheduled = true; requestAnimationFrame(flush) } }
  const enqueue = element => {
    if (!(element instanceof HTMLElement) || element.closest(skipped)) return
    pending.add(element)
    for (const child of element.querySelectorAll('*')) pending.add(child)
  }
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') pending.add(record.target)
      else for (const node of record.addedNodes) enqueue(node)
    }
    schedule()
  })
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] })
  const refresh = () => { enable(); schedule() }
  window.addEventListener('popstate', refresh)
  window.addEventListener('hashchange', refresh)
  window.__DSH_AICHAT_THEME_V1__ = { refresh, stop() {
    stopped = true
    observer.disconnect()
    window.removeEventListener('popstate', refresh)
    window.removeEventListener('hashchange', refresh)
    pending.clear()
    root.removeAttribute('data-dsh-aichat-themed')
    delete window.__DSH_AICHAT_THEME_V1__
  } }
  enqueue(document.body)
  schedule()
  return true
}
