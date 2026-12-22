import { safeWebUrl } from './providers.js'

export class ViewRequestError extends Error {
  constructor(status) {
    super(status === 401 || status === 403
      ? 'DSH 未授权访问聊天窗口，请使用本机桌面端的所有者账号。'
      : 'DSH 聊天接口请求失败（HTTP ' + status + '），请检查 AI Chat 插件版本后重新打开。')
  }
}

// Serialize switches so a late show can never cover the next tab or the settings page.
export function createWebViewClient(document, notify) {
  const window = document.defaultView
  let queue = Promise.resolve()
  function send(command) {
    const operation = queue.then(async () => {
      const response = await window.fetch('/api/web-aichat/view', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(command),
        signal: AbortSignal.timeout(22000),
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        if (body?.error !== 'native') throw new ViewRequestError(response.status)
        throw Error('Desktop unavailable')
      }
      const result = await response.json()
      if (!result.ok) throw Error('WebView2 unavailable')
      return result
    })
    queue = operation.catch(() => {})
    return operation
  }
  return async function open({ id, url }, theme) {
    let closed = false, frame = null, timer, failed = false, lastStatus
    const update = data => {
      if (closed || failed) return
      const status = {
        loading: !!data.loading, ready: true, popup: safeWebUrl(data.popup, true),
        url: safeWebUrl(data.url, true) || url,
        error: data.failed ? '网页暂时无法加载，请刷新或重新打开。' : '',
      }
      const next = JSON.stringify(status)
      if (lastStatus !== next) { lastStatus = next; notify(id, status) }
    }
    function run(command) {
      if (closed || failed) return
      send({ id, ...command }).then(update).catch(() => {
        if (closed) return
        failed = true
        window.clearInterval(timer)
        notify(id, { loading: false, ready: false, error: '网页进程已退出，请点“重新打开”。' })
      })
    }
    function position(rect, viewport) {
      if (closed || failed) return
      const scale = window.devicePixelRatio || 1
      const box = rect && !document.hidden ? {
        action: 'show', x: Math.max(0, Math.round(rect.left * scale)), y: Math.max(0, Math.round(rect.top * scale)),
        width: Math.round(rect.width * scale), height: Math.round(rect.height * scale),
      } : null
      if (JSON.stringify(box) === JSON.stringify(frame)) return
      frame = box
      window.clearInterval(timer)
      if (!frame) { run({ action: 'hide' }); return }
      // A native child window must yield to menus and dialogs drawn in the host DOM.
      let showing = false, lastPing = 0
      const sync = () => {
        const top = document.elementFromPoint?.(rect.left + rect.width / 2, rect.top + rect.height / 2)
        const visible = viewport.isConnected !== false && (!top || top === viewport || viewport.contains(top))
        if (visible && (!showing || Date.now() - lastPing >= 1000)) {
          lastPing = Date.now()
          run(frame)
        } else if (!visible && showing) run({ action: 'hide' })
        showing = visible
      }
      sync()
      timer = window.setInterval(sync, 200)
    }
    const initial = await send({ id, action: 'open', url, theme })
    update(initial)
    return {
      position,
      setTheme: value => run({ action: 'theme', url, theme: value }),
      navigate: (action, value) => run({ action, url: value }),
      async close() {
        closed = true
        window.clearInterval(timer)
        await send({ action: 'close', id }).catch(() => {})
      },
    }
  }
}
