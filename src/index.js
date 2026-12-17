import { registerWebView } from './webview-service.js'
export const inject = ['webServer', 'connection']
export function apply(ctx) {
  registerWebView(ctx)
}
