import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'

export const webhookEvents = ['conversation.created', 'ticket.created', 'ticket.updated'] as const
export type WebhookEvent = typeof webhookEvents[number]

export function parseWebhookUrl(value: string): URL | null {
  try {
    const u = new URL(value)
    if (u.protocol !== 'https:' || u.port || u.username || u.password || u.hash || !u.hostname.includes('.') || u.hostname.endsWith('.') || isIP(u.hostname.replace(/^\[|\]$/g, ''))) return null
    if (!/^[a-z0-9.-]+$/i.test(u.hostname) || /(^|\.)(localhost|local|internal|test|invalid|example|onion)$/.test(u.hostname)) return null
    return u
  } catch { return null }
}

// Deliberately IPv4-only. Deny private, loopback, link-local, CGNAT,
// documentation, benchmarking, multicast and reserved address blocks.
export function isPublicWebhookIPv4(ip: string): boolean {
  if (isIP(ip) !== 4) return false
  const [a,b,c] = ip.split('.').map(Number)
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false
  if (a === 100 && b >= 64 && b <= 127) return false
  if (a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && (b === 168 || b === 0 && (c === 0 || c === 2) || b === 88 && c === 99)) return false
  if (a === 198 && (b === 18 || b === 19 || b === 51 && c === 100)) return false
  if (a === 203 && b === 0 && c === 113) return false
  return true
}

export function signWebhook(secret: string, timestamp: string, body: string): string {
  return 'v1=' + createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')
}
export function retryWebhook(status: number): boolean {
  return status === 0 || status === 408 || status === 425 || status === 429 || status >= 500
}
