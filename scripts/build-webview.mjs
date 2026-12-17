import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const version = '1.0.4370.26'
const expected = '1c0dacac84b70109b3fd42f90c53a0ba942abc3a87590d7a4e0ccd86e4a06cf4'
const cache = 'work/webview2-sdk.zip'
const dest = 'lib/webview2'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

export async function buildWebView() {
  await mkdir('work', { recursive: true })
  await mkdir(dest, { recursive: true })
  let bytes = await readFile(cache).catch(() => null)
  if (!bytes || digest(bytes) !== expected) {
    const url = 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/' + version + '/microsoft.web.webview2.' + version + '.nupkg'
    const response = await fetch(url)
    if (!response.ok) throw Error('WebView2 SDK download failed: ' + response.status)
    bytes = Buffer.from(await response.arrayBuffer())
    if (digest(bytes) !== expected) throw Error('WebView2 SDK checksum mismatch')
    await writeFile(cache, bytes)
  }
  const files = ['lib/net462/Microsoft.Web.WebView2.Core.dll', 'build/native/x64/WebView2Loader.dll', 'LICENSE.txt', 'NOTICE.txt']
  const extracted = 'work/webview2-sdk-' + version
  await mkdir(extracted, { recursive: true })
  execFileSync('tar.exe', ['-xf', cache, '-C', extracted, ...files], { windowsHide: true })
  for (const file of files) await copyFile(join(extracted, file), join(dest, file.split('/').pop()))
  const compiler = join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe')
  execFileSync(compiler, ['/nologo', '/target:exe', '/platform:x64', '/optimize+', '/utf8output',
    '/r:System.Web.Extensions.dll', '/r:' + join(dest, 'Microsoft.Web.WebView2.Core.dll'),
    '/out:' + join(dest, 'ChatView.exe'), join('src', 'ChatView.cs')], { windowsHide: true, stdio: 'inherit' })
}
