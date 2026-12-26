import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { guestThemeCSS, installGuestTheme } from '../src/theme.js'

const waitPaint = window => new Promise(resolve => window.setTimeout(resolve, 60))
const gold = {
  scheme: 'dark', background: 'transparent', surface: 'transparent',
  foreground: 'rgb(238, 197, 103)', muted: 'rgb(190, 190, 196)', border: 'rgb(100, 100, 110)',
}
function page(url = 'https://chat.example.com/') {
  const dom = new JSDOM(`<!doctype html><html><head><style>
    * { background-image:none; }
    body { background:#fff; color:#222; }
    main { background:#fafafa; }
    textarea { background:#eee; color:#222; border:1px solid #ccc; }
    .brand { background:rgb(0, 50, 240); color:white; }
    pre { background:#101010; color:#efefef; }
  </style></head><body><main><p>Sample message</p><textarea></textarea>
    <button class="brand">Brand</button><pre><code>const x = 1</code></pre>
    <div id="captcha-widget"><p>Verification</p></div></main></body></html>`,
    { url, runScripts: 'outside-only', pretendToBeVisual: true })
  const apply = enabled => dom.window.eval(`(${installGuestTheme.toString()})('https://chat.example.com', ${enabled})`)
  return { dom, apply, window: dom.window, doc: dom.window.document }
}

test('guest themes neutral chat surfaces and dynamic content while preserving media, code and challenge regions', async () => {
  const { dom, apply, window, doc } = page()
  try {
    assert.equal(apply(true), true)
    await waitPaint(window)
    assert.equal(doc.querySelector('main').getAttribute('data-aic-bg'), 'base')
    assert.equal(doc.querySelector('textarea').getAttribute('data-aic-bg'), 'surface')
    assert.equal(doc.querySelector('textarea').getAttribute('data-aic-fg'), 'normal')
    assert.equal(doc.querySelector('.brand').hasAttribute('data-aic-bg'), false)
    assert.equal(doc.querySelector('.brand').hasAttribute('data-aic-fg'), false)
    assert.equal(doc.querySelector('code').hasAttribute('data-aic-fg'), false)
    assert.equal(doc.querySelector('#captcha-widget p').hasAttribute('data-aic-fg'), false)
    const message = doc.createElement('section')
    message.style.backgroundColor = 'rgb(240, 240, 240)'
    doc.querySelector('main').appendChild(message)
    await waitPaint(window)
    assert.equal(message.getAttribute('data-aic-bg'), 'surface')
  } finally { dom.window.close() }
})

test('Doubao keeps its modal backing and mask opaque over a transparent themed chat', async () => {
  const origin = 'https://www.doubao.com'
  const { dom, doc, window } = page(origin)
  try {
    doc.body.innerHTML = '<main><div class="bg-dbx-bg-mask"></div><div><section></section></div></main>'
    const panel = doc.querySelector('section')
    panel.style.backgroundColor = 'white'
    panel.style.color = 'black'
    const mask = doc.querySelector('.bg-dbx-bg-mask')
    mask.style.backgroundColor = 'rgba(0,0,0,0.2)'
    window.eval(`(${installGuestTheme.toString()})(${JSON.stringify(origin)})`)
    const style = doc.createElement('style')
    style.textContent = guestThemeCSS(gold, origin)
    doc.head.append(style)
    await waitPaint(window)
    assert.equal(panel.getAttribute('data-aic-bg'), 'surface')
    assert.equal(window.getComputedStyle(mask).backgroundColor, 'rgba(0, 0, 0, 0.2)')
    panel.parentElement.setAttribute('role', 'dialog')
    assert.equal(window.getComputedStyle(panel).backgroundColor, 'rgb(255, 255, 255)')
    assert.equal(window.getComputedStyle(panel).color, 'rgb(0, 0, 0)')
    assert.equal(window.getComputedStyle(doc.querySelector('main')).backgroundColor, 'rgba(0, 0, 0, 0)')
  } finally { dom.window.close() }
})

test('Kimi menu stays legible, and only its home logo receives the dark skin filter', () => {
  const origin = 'https://www.kimi.com'
  const { dom, window, doc } = page(origin)
  try {
    doc.body.innerHTML = `<div class="home-banner"><div class="single-doodle"><img></div></div>
      <div role="menu"><textarea data-aic-bg="surface" data-aic-fg="normal"></textarea></div><img>`
    const style = doc.createElement('style')
    style.textContent = guestThemeCSS(gold, origin)
    doc.head.append(style)
    const [logo, attachment] = doc.querySelectorAll('img')
    doc.documentElement.setAttribute('data-dsh-aichat-themed', '')
    assert.equal(window.getComputedStyle(doc.querySelector('textarea')).backgroundColor, 'rgb(238, 238, 238)')
    assert.match(window.getComputedStyle(logo).filter, /invert/)
    assert.doesNotMatch(window.getComputedStyle(attachment).filter, /invert/)
    style.textContent = guestThemeCSS({ ...gold, scheme: 'light' }, origin)
    assert.doesNotMatch(window.getComputedStyle(logo).filter, /invert/)
  } finally { dom.window.close() }
})

test('decoration overrides are scoped to the matching origin and never remove arbitrary backgrounds', () => {
  const sites = [
    ['https://yuanbao.tencent.com', ['aiCreationPageShell', 'agent-dialogue__content--common__line']],
    ['https://www.doubao.com', ['greeting-text-', 'bg-dbx-bg-mask']],
    ['https://www.kimi.com', ['input-options-tray', 'next-sidebar__footer']],
    ['https://gemini.google.com', ['lm-glow']],
    ['https://www.qianwen.com', ['span.pointer-events-none.select-none']],
  ]
  for (const [origin, markers] of sites) {
    const css = guestThemeCSS(gold, origin)
    for (const marker of markers) {
      assert.ok(css.includes(marker))
      assert.ok(!guestThemeCSS(gold, origin + '.example.com').includes(marker))
    }
    assert.ok(!css.includes('* { background'))
  }
})

test('Yuanbao keeps popup backgrounds and text intact even for previously themed nodes', () => {
  const { dom, window, doc } = page('https://yuanbao.tencent.com/chat/')
  try {
    const style = doc.createElement('style')
    style.textContent = guestThemeCSS({ scheme: 'dark', surface: 'transparent', foreground: '#fff' }, window.location.origin)
    doc.head.append(style)
    doc.documentElement.setAttribute('data-dsh-aichat-themed', '')
    const main = doc.querySelector('main')
    const input = doc.querySelector('textarea')
    input.setAttribute('data-aic-bg', 'surface')
    input.setAttribute('data-aic-fg', 'normal')
    for (const name of ['agent-Login', 't-dialog__mask', 'auto-search-guide-popup', 'index_downloadPCAdsWrapperNew__test']) {
      main.className = name
      assert.equal(window.getComputedStyle(input).backgroundColor, 'rgb(238, 238, 238)')
      assert.equal(window.getComputedStyle(input).color, 'rgb(34, 34, 34)')
    }
    main.className = 'agent-dialogue app-search-bar !bg-background-modal'
    assert.equal(window.getComputedStyle(input).backgroundColor, 'rgba(0, 0, 0, 0)')
    assert.equal(window.getComputedStyle(input).color, 'rgb(255, 255, 255)')
    input.setAttribute('role', 'dialog')
    assert.equal(window.getComputedStyle(input).backgroundColor, 'rgb(238, 238, 238)')
  } finally { dom.window.close() }
})

test('only Yuanbao themed pages hide the decorative canvas behind the chat', () => {
  const { dom, doc } = page('https://yuanbao.tencent.com/chat/')
  try {
    const style = doc.createElement('style')
    style.textContent = guestThemeCSS({ scheme: 'dark' }, 'https://yuanbao.tencent.com')
    doc.head.append(style)
    doc.body.innerHTML = '<div class="agent-dialogue"><canvas class="AuroraBgMotion_canvas__sample"></canvas><canvas></canvas></div>'
    const [wallpaper, other] = doc.querySelectorAll('canvas')
    const visible = node => dom.window.getComputedStyle(node).visibility !== 'hidden'
    assert.ok(visible(wallpaper))
    doc.documentElement.setAttribute('data-dsh-aichat-themed', '')
    assert.ok(!visible(wallpaper))
    assert.ok(visible(other))
    assert.doesNotMatch(guestThemeCSS({}, 'https://chat.deepseek.com'), /AuroraBgMotion/)
  } finally { dom.window.close() }
})

test('disabling guest theme cancels pending work and does not change input or account storage', async () => {
  const { dom, apply, window, doc } = page()
  try {
    const input = doc.querySelector('textarea')
    input.value = 'unsent draft'
    window.localStorage.setItem('session', 'untouched')
    apply(true)
    apply(false)
    await waitPaint(window)
    assert.equal(doc.documentElement.hasAttribute('data-dsh-aichat-themed'), false)
    assert.equal(input.value, 'unsent draft')
    assert.equal(window.localStorage.getItem('session'), 'untouched')
    apply(true)
    await waitPaint(window)
    assert.equal(doc.documentElement.hasAttribute('data-dsh-aichat-themed'), true)
  } finally { dom.window.close() }
})

test('guest styling does not activate on another origin or login routes, and pauses for SPA login navigation', async () => {
  for (const url of ['https://accounts.example.com/', 'https://chat.example.com/login', 'https://chat.example.com/sign_in', 'https://chat.example.com/sign_up', 'https://chat.example.com/auth/callback']) {
    const { dom, apply, doc } = page(url)
    assert.equal(apply(true), false)
    assert.equal(doc.documentElement.hasAttribute('data-dsh-aichat-themed'), false)
    dom.window.close()
  }
  const { dom, apply, window, doc } = page()
  try {
    apply(true)
    await waitPaint(window)
    window.history.pushState(null, '', '/login')
    doc.body.appendChild(doc.createElement('div'))
    await waitPaint(window)
    assert.equal(doc.documentElement.hasAttribute('data-dsh-aichat-themed'), false)
  } finally { dom.window.close() }
})
