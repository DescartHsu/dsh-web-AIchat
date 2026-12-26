// Windows integration test. After building, run: electron test/desktop-overlay.cjs
const { app, BrowserWindow, WebContentsView } = require('electron')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { createInterface } = require('node:readline')
const { setTimeout: delay } = require('node:timers/promises')
const assert = require('node:assert/strict')

const profile = mkdtempSync(join(tmpdir(), 'aichat-overlay-'))
app.setPath('userData', join(profile, 'electron'))
const timeout = setTimeout(() => app.exit(2), 30000)

async function check() {
  // Off-screen windows cause Chromium to suppress the overlay's native widget.
  const owner = new BrowserWindow({ width: 900, height: 650, show: false, titleBarStyle: 'hidden' })
  await owner.loadURL('data:text/html,<main>Chat</main>')
  owner.showInactive()
  const helper = spawn(join(__dirname, '../lib/webview2/ChatView.exe'),
    [String(process.pid), process.execPath, join(profile, 'webview')], { windowsHide: true })
  const replies = createInterface({ input: helper.stdout })[Symbol.asyncIterator]()
  const send = async (action, options) => {
    helper.stdin.write(JSON.stringify({ id: 'test', action, ...options }) + '\n')
    const reply = JSON.parse((await replies.next()).value)
    assert.equal(reply.ok, true, action)
    return reply.visible
  }
  const show = () => send('show', { x: 100, y: 120, width: 640, height: 360 })
  // A repeated open for an existing id returns status without changing visibility.
  const status = () => send('open', { url: 'https://chat.invalid/', profile: 'overlay-test' })
  const overlay = new WebContentsView()
  overlay.setBackgroundColor('#00000000')
  try {
    await status()
    assert.equal(await show(), true)
    owner.contentView.addChildView(overlay)
    overlay.setBounds({ x: 0, y: 40, width: 850, height: 540 })
    await overlay.webContents.loadURL('data:text/html,<button>OK</button>')
    overlay.webContents.focus()
    await delay(400)
    assert.equal(await status(), false, 'already visible chat must yield without waiting for the next heartbeat')
    assert.equal(await show(), false, 'heartbeat must not cover the dialog')
    owner.contentView.removeChildView(overlay)
    await delay(400)
    assert.equal(await status(), true, 'chat must return after the last overlay closes')
    owner.contentView.addChildView(overlay)
    overlay.setBounds({ x: 0, y: 40, width: 850, height: 540 })
    await delay(200)
    assert.equal(await show(), false)
    await send('hide')
    owner.contentView.removeChildView(overlay)
    await delay(400)
    assert.equal(await status(), false, 'leaving AI Chat while covered must cancel restoration')
    await send('close')
    console.log('PASS Desktop overlay hide, heartbeat, restore and cancellation')
  } finally {
    helper.stdin.end()
    if (helper.exitCode === null) await once(helper, 'exit')
    overlay.webContents.close()
    owner.destroy()
  }
}

app.on('window-all-closed', () => {})
app.whenReady().then(check).then(() => finish(0), error => { console.error(error); finish(1) })
function finish(code) {
  clearTimeout(timeout)
  // Electron may still hold open files until exit.
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 2 }) } catch {}
  app.exit(code)
}
