import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable, PassThrough } from 'node:stream'
import { EventEmitter } from 'node:events'
import { webViewCommand, createWebViewService, registerWebView } from '../src/webview-service.js'

test('WebView2 profiles are stable across restarts and isolate providers without trusting client paths or scripts', () => {
  const input = { id: 'deepseek', action: 'open', url: 'https://chat.deepseek.com/', profile: '../profile', theme: null, script: 'untrusted' }
  const command = webViewCommand(input)
  assert.match(command.profile, /^chat-[a-f0-9]{40}$/)
  assert.equal(command.profile, webViewCommand(input).profile)
  assert.notEqual(command.profile, webViewCommand({ ...input, id: 'custom-yuanbao' }).profile)
  assert.equal(command.script, undefined)
  assert.match(command.theme, /installDeepseekNoticeDismissal/)
  assert.throws(() => webViewCommand({ ...input, url: 'https://example.org/' }))
  assert.throws(() => webViewCommand({ ...input, id: '../profile' }))
  assert.throws(() => webViewCommand({ ...input, action: 'url', url: 'file:///c:/private' }))
  assert.throws(() => webViewCommand({ ...input, theme: { scheme: 'dark', foreground: 'url(example)' } }))
  assert.throws(() => webViewCommand({ ...input, action: 'execute' }))
  assert.throws(() => webViewCommand({ ...input, action: 'show', x: -5, y: 30, width: 960, height: 400 }))
})

test('only authenticated local JSON requests can control the Windows chat view', async () => {
  let route, dispose, calls = 0
  const connection = { requestRejection: req => req.refusal }
  registerWebView({
    effect: register => { dispose = register() },
    connection,
    webServer: { register(spec) { route = spec; return () => {} } },
  }, { async request() { calls++; return { ok: true } }, dispose() {} })
  async function request(patch, body = '{"action":"close","id":"deepseek"}') {
    const req = Object.assign(Readable.from([Buffer.from(body)]), { socket: { remoteAddress: '127.0.0.1' },
      method: 'POST', headers: { 'content-type': 'application/json' }, ...patch })
    let status
    await route.handler(req, { writeHead: code => { status = code }, end() {} })
    return status
  }
  assert.equal(await request({ refusal: 401 }), 401)
  assert.equal(await request({ socket: { remoteAddress: '192.168.0.7' } }), 403)
  assert.equal(await request({ method: 'GET' }), 405)
  assert.equal(await request({ headers: {} }), 415)
  assert.equal(await request({}, 'x'.repeat(16385)), 413)
  assert.equal(await request({}, '{}'), 400)
  assert.equal(calls, 0)
  assert.equal(await request({}), 200)
  assert.equal(calls, 1)
  connection.admit = req => ({ peer: req.peer })
  assert.equal(await request({}), 403)
  assert.equal(await request({ peer: { principal: { kind: 'guest' } } }), 403)
  assert.equal(await request({ peer: { principal: { kind: 'owner' } } }), 200)
  assert.equal(calls, 2)
  dispose()
})

test('DSH 0.3 passes the authenticated peer to the route without requestRejection', async () => {
  let route, calls = 0
  registerWebView({
    effect: register => register(),
    connection: {},
    webServer: { register(spec) { route = spec; return () => {} } },
  }, { async request() { calls++; return { ok: true } }, dispose() {} })
  assert.equal(route.auth, 'required')
  const owner = { principal: { kind: 'owner' } }
  async function request(peer, remoteAddress = '127.0.0.1') {
    const req = Object.assign(Readable.from([Buffer.from('{"action":"open","id":"deepseek","url":"https://chat.deepseek.com/"}')]),
      { socket: { remoteAddress }, method: 'POST', headers: { 'content-type': 'application/json' } })
    let status
    await route.handler(req, { writeHead: code => { status = code }, end() {} }, peer)
    return status
  }
  assert.equal(await request(undefined), 403)
  assert.equal(await request({}), 403)
  assert.equal(await request({ principal: { kind: 'guest' } }), 403)
  assert.equal(await request(owner, '192.168.0.7'), 403)
  assert.equal(calls, 0)
  assert.equal(await request(owner), 200)
  assert.equal(await request(owner, '::1'), 200)
  assert.equal(calls, 2)
})

test('a crashed view rejects outstanding requests and the next open starts a fresh process', async () => {
  const workers = []
  const service = createWebViewService(() => {
    const worker = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough() })
    workers.push(worker)
    return worker
  })
  const open = { action: 'open', id: 'deepseek' }
  const first = service.request(open)
  workers[0].emit('exit', 1)
  await assert.rejects(first, /exited/)
  const next = service.request(open)
  workers[1].stdout.write('{"ok":true}\n')
  assert.deepEqual(await next, { ok: true })
  service.dispose()
  assert.ok(workers.every(worker => worker.stdin.writableEnded))
})
