import { describe, expect, it } from 'vitest'
import { isObjectIdentifier, isSessionAccessPayload, isRefreshTokenShape, isBcryptPasswordLength, workspaceQuotaKey } from '../src/services/securityPolicy.js'
const user = 'a'.repeat(24), sid = 'b'.repeat(24)
describe('security policy', () => {
  it('accepts only 24-character hex identifiers', () => {
    expect(isObjectIdentifier(user)).toBe(true)
    expect(isObjectIdentifier('z'.repeat(24))).toBe(false)
    expect(isObjectIdentifier({ $ne: null })).toBe(false)
  })
  it('requires a session-bound access payload', () => {
    expect(isSessionAccessPayload({ sub: user, sid, typ: 'access' })).toBe(true)
    expect(isSessionAccessPayload({ sub: user, typ: 'access' })).toBe(false)
    expect(isSessionAccessPayload({ sub: user, sid, typ: 'refresh' })).toBe(false)
    expect(isSessionAccessPayload(null)).toBe(false)
  })
  it('requires a canonical refresh token shape', () => {
    expect(isRefreshTokenShape('A_-9'.repeat(16))).toBe(true)
    expect(isRefreshTokenShape('a'.repeat(63))).toBe(false)
    expect(isRefreshTokenShape('a'.repeat(63) + '=')).toBe(false)
    expect(isRefreshTokenShape(['a'])).toBe(false)
  })
  it('enforces bcrypt byte length rather than character count', () => {
    expect(isBcryptPasswordLength('a'.repeat(72))).toBe(true)
    expect(isBcryptPasswordLength('a'.repeat(73))).toBe(false)
    expect(isBcryptPasswordLength('é'.repeat(36))).toBe(true)
    expect(isBcryptPasswordLength('é'.repeat(37))).toBe(false)
  })
  it('separates user and workspace quota keys', () => {
    expect(workspaceQuotaKey(user,sid)).not.toBe(workspaceQuotaKey(sid,user))
    expect(workspaceQuotaKey(user,sid)).not.toBe(workspaceQuotaKey(user,user))
  })
})
