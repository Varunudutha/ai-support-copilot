import { describe, expect, it } from 'vitest'
import { normalizeWidgetOrigin, isWidgetOriginAllowed, newVisitorToken, visitorTokenHash, parseVisitorToken } from '../src/services/widgetSecurity.js'
describe('widget security', () => {
  it('normalizes a secure origin', () => { expect(normalizeWidgetOrigin('https://EXAMPLE.com/')).toBe('https://example.com') })
  it('rejects paths, credentials, query and fragments', () => { for (const origin of ['https://example.com/path','https://u:p@example.com','https://example.com/?a=b','https://example.com/#x']) expect(normalizeWidgetOrigin(origin)).toBeNull() })
  it('rejects unsafe protocols and wildcards', () => { for (const origin of ['http://example.com','file:///tmp/a','null','*','https://*.example.com']) expect(normalizeWidgetOrigin(origin)).toBeNull() })
  it('accepts explicit loopback development ports', () => { expect(normalizeWidgetOrigin('http://127.0.0.1:8090')).toBe('http://127.0.0.1:8090') })
  it('matches scheme host and port exactly', () => { const a=['https://example.com:8443']; expect(isWidgetOriginAllowed('https://example.com:8443',a)).toBe(true); for (const o of ['https://example.com','http://example.com:8443','https://evil.example.com:8443']) expect(isWidgetOriginAllowed(o,a)).toBe(false) })
  it('rejects missing origins and legacy wildcards', () => { expect(isWidgetOriginAllowed(undefined,['*'])).toBe(false); expect(isWidgetOriginAllowed('https://example.com',['*'])).toBe(false) })
  it('generates high entropy visitor tokens and hashes them', () => { const a=newVisitorToken(), b=newVisitorToken(); expect(a).toMatch(/^[a-f0-9]{64}$/); expect(a).not.toBe(b); expect(visitorTokenHash(a)).toMatch(/^[a-f0-9]{64}$/); expect(visitorTokenHash(a)).not.toBe(a) })
  it('parses only the visitor token format', () => { const token=newVisitorToken(); expect(parseVisitorToken(`Bearer ${token}`)).toBe(token); expect(parseVisitorToken('Bearer dashboard.jwt.token')).toBeNull(); expect(parseVisitorToken(undefined)).toBeNull() })
})
