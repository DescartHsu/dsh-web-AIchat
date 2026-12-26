// An isolated SDK keeps the host's Cordis and client modules out of the plugin package.
const { spawnSync } = require('node:child_process')
const { resolve } = require('node:path')
const root = resolve(__dirname, '..')
const sdk = process.env.DSH_SDK_ROOT || resolve(__dirname, 'dsh-sdk/node_modules/@deepseek-ai')
for (const args of [['test/dsh-host-smoke.cjs'], ['--test', 'test/client.test.mjs']]) {
  const result = spawnSync(process.execPath, args, {
    cwd: root, stdio: 'inherit', windowsHide: true, env: { ...process.env, DSH_SDK_ROOT: sdk },
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
