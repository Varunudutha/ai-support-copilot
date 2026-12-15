import { createHash, randomBytes } from 'node:crypto'

// Allow only HTTPS origins, except explicit loopback HTTP development sites.
export function normalizeWidgetOrigin(value: string): string | null {
  try {
    const u = new URL(value)
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && loopback)) return null
    if (u.hostname.includes('*') || u.username || u.password || u.pathname !== '/' || u.search || u.hash || u.origin === 'null') return null
    return u.origin
  } catch { return null }
}
export function isWidgetOriginAllowed(origin: string | undefined, allowed: readonly string[]): boolean {
  if (!origin || normalizeWidgetOrigin(origin) !== origin) return false
  return allowed.some(value => normalizeWidgetOrigin(value) === origin)
}
export function newVisitorToken(): string { return randomBytes(32).toString('hex') }
export function visitorTokenHash(token: string): string { return createHash('sha256').update(token).digest('hex') }
export function parseVisitorToken(header: string | undefined): string | null {
  return /^Bearer ([a-f0-9]{64})$/.exec(header ?? '')?.[1] ?? null
}
export const WIDGET_SESSION_MS = 24 * 60 * 60 * 1000
