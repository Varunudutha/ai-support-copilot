import { Resolver } from 'node:dns/promises'
import { request } from 'node:https'
import { parseWebhookUrl, isPublicWebhookIPv4, signWebhook } from './webhookSecurity.js'

export type DeliveryResult = { status: number; error: string; permanent?: boolean }
export async function deliverWebhook(url: string, secret: string, id: string, event: string, body: string): Promise<DeliveryResult> {
  const target = parseWebhookUrl(url)
  if (!target || !secret) return { status: 0, error: 'Invalid destination or signing key', permanent: true }
  let addresses: string[]
  try { addresses = await new Resolver({ timeout: 2000, tries: 1 }).resolve4(target.hostname) }
  catch { return { status: 0, error: 'Public IPv4 DNS lookup failed' } }
  if (!addresses.length || addresses.some(ip => !isPublicWebhookIPv4(ip))) return { status: 0, error: 'Destination resolves to a blocked address', permanent: true }
  const timestamp = String(Math.floor(Date.now() / 1000))
  // Pin the validated address. Preserve hostname for TLS SNI/certificate verification
  // and HTTP Host. No redirects, credentials, custom headers or response-body storage.
  return new Promise(resolve => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let settled = false
    const finish = (result: DeliveryResult) => { if (settled) return; settled = true; if (timer) clearTimeout(timer); resolve(result) }
    const req = request({ hostname: addresses[0], port: 443, servername: target.hostname, rejectUnauthorized: true, agent: false, family: 4, method: 'POST', path: target.pathname + target.search, headers: {
      Host: target.host, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
      'X-Webhook-Id': id, 'X-Webhook-Event': event, 'X-Webhook-Timestamp': timestamp, 'X-Webhook-Signature': signWebhook(secret, timestamp, body),
    } }, res => {
      const status = res.statusCode ?? 0
      finish({ status, error: status >= 200 && status < 300 ? '' : `HTTP ${status}` })
      res.destroy()
    })
    req.on('error', () => finish({ status: 0, error: 'HTTPS delivery failed' }))
    timer = setTimeout(() => { finish({ status: 0, error: 'Delivery timed out' }); req.destroy() }, 8000)
    req.end(body)
  })
}
