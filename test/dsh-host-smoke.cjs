// Run with Electron in Node mode and DSH_SDK_ROOT pointing at the Desktop SDK.
// No connection to the user's running DSH server or its authentication data.
const { join, resolve } = require('node:path')
const { randomUUID } = require('node:crypto')
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')

async function smoke() {
  const sdk = name => require(join(process.env.DSH_SDK_ROOT, name))
  const { Context } = sdk('cordis')
  const { Loader } = sdk('cordis-plugin-loader')
  const ctx = new Context()
  try {
    await ctx.plugin(sdk('dsh-host-webserver').WebServer, { host: '127.0.0.1', port: 0 }).await()
    await ctx.plugin(sdk('dsh-client-connection')).await()
    const cookie = 'smoke=' + randomUUID()
    ctx.connection.authentication.register({
      authenticate: request => request.headers.cookie === cookie ? ctx.connection.browserPeer : undefined,
    })
    const plugin = Loader.prototype.unwrapExports(require(resolve(process.argv[2] || 'lib/index.js')))
    const fiber = ctx.plugin(plugin)
    await fiber.await()
    const url = ctx.webServer.getOrigin() + '/api/web-aichat/view'
    const post = (action, extra = {}, authenticated = true) => fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json', ...(authenticated ? { cookie } : {}) },
      body: JSON.stringify({ action, id: 'custom-yuanbao', ...extra }),
    })
    assert.equal((await post('hide', {}, false)).status, 401)
    async function send(action, extra) {
      const response = await post(action, extra)
      assert.equal(response.status, 200, action + ' returned ' + response.status)
      const result = await response.json()
      assert.equal(result.ok, true, action + ' failed')
      return result
    }
    await send('hide')
    console.log('PASS DSH admission and authenticated POST')
    if (process.env.AICHAT_TEST_NATIVE === '1') {
      assert.ok(process.env.DSH_HOME, 'use an isolated test home')
      await send('open', { url: 'https://yuanbao.tencent.com/chat/' })
      let status
      for (let i = 0; i < 50; i++) {
        status = await send('show', { x: 100, y: 100, width: 640, height: 480 })
        if (!status.loading) break
        await delay(300)
      }
      assert.equal(status.loading, false)
      assert.equal(status.failed, false)
      assert.equal(status.visible, true, 'the native child and its controller must both be visible')
      assert.equal(new URL(status.url).hostname, 'yuanbao.tencent.com')
      assert.equal((await send('hide')).visible, false)
      assert.equal((await send('show', { x: 120, y: 100, width: 480, height: 360 })).visible, true)
      assert.equal((await send('show', { x: 120, y: 100, width: 0, height: 0 })).visible, false)
      assert.equal((await send('show', { x: 100, y: 100, width: 640, height: 480 })).visible, true)
      await send('close')
      console.log('PASS native WebView2 Yuanbao open/show/load/hide/close')
    }
    await fiber.dispose()
    assert.equal((await post('hide')).status, 404, 'unloaded plugin must release the route')
    await ctx.plugin(plugin).await()
    await send('hide')
    console.log('PASS DSH unload and reactivation')
  } finally {
    await ctx.fiber.dispose()
  }
}
smoke().catch(error => { console.error(error); process.exitCode = 1 })
