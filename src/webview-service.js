import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join, resolve, dirname, basename } from 'node:path'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { DEFAULT_PROVIDERS, safeWebUrl } from './providers.js'
import { guestThemeCSS, installGuestTheme } from './theme.js'
import { installDeepseekNoticeDismissal } from './deepseek-notice.js'

const commands = new Set(['open', 'show', 'hide', 'close', 'theme', 'url', 'back', 'forward', 'reload', 'dismiss'])
const builtins = new Map(DEFAULT_PROVIDERS.map(site => [site.id, site.url]))

function guestScript(origin, theme) {
  const enabled = !!theme
  let css = ''
  if (enabled) {
    if (!['dark', 'light'].includes(theme.scheme)) throw Error('Invalid scheme')
    const palette = { scheme: theme.scheme, background: 'transparent', surface: 'transparent' }
    for (const key of ['foreground', 'muted', 'border', 'accent', 'accentText']) {
      if (typeof theme[key] !== 'string' || !/^rgb\(\d{1,3}, \d{1,3}, \d{1,3}\)$/.test(theme[key])) throw Error('Invalid color')
      palette[key] = theme[key]
    }
    css = guestThemeCSS(palette, origin)
  }
  const notice = origin === 'https://chat.deepseek.com' ? '(' + installDeepseekNoticeDismissal.toString() + ')();' : ''
  return '(()=>{if(location.origin!==' + JSON.stringify(origin) + ')return;' + notice
    + 'const active=(' + installGuestTheme.toString() + ')(' + JSON.stringify(origin) + ',' + enabled + ');'
    + 'document.getElementById("aic-webview-style")?.remove();if(!active)return;'
    + 'const style=document.createElement("style");style.id="aic-webview-style";style.textContent='
    + JSON.stringify(css) + ';document.head.append(style)})()'
}

// Only the host constructs scripts and profile names. Never forward renderer commands verbatim.
export function webViewCommand(input) {
  const { action, id } = input
  if (!commands.has(action) || typeof id !== 'string' || (!builtins.has(id) && !/^custom-[a-zA-Z0-9-]{1,80}$/.test(id))) throw Error('Invalid tab')
  const result = { action, id }
  if (action === 'open' || action === 'theme' || action === 'url') {
    const url = safeWebUrl(input.url, true)
    if (!url || url.length > 8192) throw Error('Invalid URL')
    if (action !== 'url' && builtins.has(id) && builtins.get(id) !== url) throw Error('Invalid website')
    result.url = url
    if (action !== 'url') result.theme = guestScript(new URL(url).origin, input.theme)
    if (action === 'open') result.profile = 'chat-' + createHash('sha256').update(id).digest('hex').slice(0, 40)
  }
  if (action === 'show') {
    for (const key of ['x', 'y', 'width', 'height']) {
      const value = input[key]
      if (!Number.isInteger(value) || value < 0 || value > 32768) throw Error('Invalid viewport')
      result[key] = value
    }
  }
  return result
}

function profileDirectory() {
  const configured = process.env.DSH_HOME?.trim()
  const root = !configured ? join(homedir(), '.dsh') : configured === '~' ? homedir()
    : /^~[\\/]/.test(configured) ? join(homedir(), configured.slice(2)) : resolve(configured)
  return join(root, 'dsh-web-aichat', 'webview2')
}

function startBrowser() {
  if (process.platform !== 'win32') throw Error('Windows Desktop required')
  let desktop = process.execPath
  if (basename(desktop).toLowerCase() !== 'deepseek harness.exe') {
    // Some older Desktop builds run the plugin host with a bundled node.exe.
    let directory = dirname(process.execPath)
    for (let depth = 0; depth < 9; depth++) {
      desktop = join(directory, 'DeepSeek Harness.exe')
      if (existsSync(desktop)) break
      directory = dirname(directory)
    }
  }
  const exe = join(dirname(fileURLToPath(import.meta.url)), 'webview2', 'ChatView.exe')
  return spawn(exe, [String(process.ppid), desktop, profileDirectory()],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
}

export function createWebViewService(start = startBrowser) {
  let child, disposed = false
  const pending = new Set()
  function disconnect(worker) {
    if (child !== worker) return
    child = null
    worker.stdin.end()
    for (const request of pending) request.reject(Error('Chat view exited'))
    pending.clear()
  }
  function connect() {
    const worker = start()
    child = worker
    worker.once('error', () => disconnect(worker))
    worker.once('exit', () => disconnect(worker))
    worker.stdin.on('error', () => disconnect(worker))
    const lines = createInterface({ input: worker.stdout })
    lines.on('line', line => {
      if (child !== worker) return
      const request = pending.values().next().value
      if (!request) return
      pending.delete(request)
      try { request.resolve(JSON.parse(line)) } catch (error) { request.reject(error) }
    })
  }
  async function request(command) {
    if (disposed || pending.size >= 64) throw Error('Chat view unavailable')
    if (!child) {
      if (command.action !== 'open') return { ok: ['close', 'hide'].includes(command.action) }
      connect()
    }
    const worker = child
    const deadline = setTimeout(() => disconnect(worker), 20000)
    try {
      return await new Promise((resolve, reject) => {
        pending.add({ resolve, reject })
        worker.stdin.write(JSON.stringify(command) + '\n')
      })
    } finally { clearTimeout(deadline) }
  }
  return { request, dispose() { disposed = true; if (child) disconnect(child) } }
}

export function registerWebView(ctx, service = createWebViewService()) {
  ctx.effect(() => {
    const unregister = ctx.webServer.register({ kind: 'exact', path: '/api/web-aichat/view', auth: 'required',
      handler: async (req, res, peer) => {
        function reply(code, body = { ok: false }) {
          res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
          res.end(JSON.stringify(body))
        }
        if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket?.remoteAddress)) return reply(403)
        // DSH 0.3 authenticates before dispatch and passes the admitted peer.
        // Keep the exact HTTP route to enforce loopback-only access as well.
        const legacy = typeof ctx.connection.requestRejection === 'function'
        if (legacy) {
          const refusal = ctx.connection.requestRejection(req)
          if (refusal !== undefined) return reply(refusal)
        }
        const canAdmit = legacy && typeof ctx.connection.admit === 'function'
        const admitted = canAdmit ? ctx.connection.admit(req)?.peer : peer
        if ((!legacy || canAdmit || admitted) && admitted?.principal?.kind !== 'owner') return reply(403)
        if (req.method !== 'POST') return reply(405)
        if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return reply(415)
        let command
        try {
          const chunks = []
          let size = 0
          for await (const chunk of req) {
            size += chunk.length
            if (size > 16384) return reply(413)
            chunks.push(chunk)
          }
          command = webViewCommand(JSON.parse(Buffer.concat(chunks).toString('utf8')))
        } catch { return reply(400) }
        try { reply(200, await service.request(command)) } catch { reply(503, { ok: false, error: 'native' }) }
      },
    })
    return () => { unregister(); service.dispose() }
  }, 'web-aichat: embedded browser')
}
