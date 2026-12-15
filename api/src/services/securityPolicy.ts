export function isObjectIdentifier(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value)
}
export function isSessionAccessPayload(value: unknown): value is { sub: string; sid: string; typ: 'access' } {
  if (!value || typeof value !== 'object') return false
  const p = value as Record<string, unknown>
  return p.typ === 'access' && isObjectIdentifier(p.sub) && isObjectIdentifier(p.sid)
}
export function isRefreshTokenShape(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{64}$/.test(value)
}
export function isBcryptPasswordLength(value: string): boolean {
  return new TextEncoder().encode(value).length <= 72
}
export function workspaceQuotaKey(userId: string, workspaceId: string): string {
  return `${userId}:${workspaceId}`
}
