import { describe, it, expect } from 'vitest'
import { createHmac } from 'node:crypto'
import { parseWebhookUrl, isPublicWebhookIPv4, signWebhook, retryWebhook } from '../src/services/webhookSecurity.js'

describe('secure webhook delivery policy', () => {
  it('accepts HTTPS hostname on port 443', () => { expect(parseWebhookUrl('https://hooks.example.com/receive')).not.toBeNull() })
  it('rejects unsafe URLs', () => { for (const url of ['http://hooks.example.com', 'https://localhost', 'https://127.0.0.1', 'https://[::1]', 'https://hooks.example.com:8443', 'https://user:pass@hooks.example.com', 'https://hooks.example.com/#x', 'file:///etc/passwd', 'https://169.254.169.254']) expect(parseWebhookUrl(url)).toBeNull() })
  it('rejects private and reserved addresses', () => { for (const ip of ['0.1.2.3','127.0.0.1','10.0.0.1','172.16.1.1','192.168.1.1','169.254.169.254','100.64.0.1','192.0.2.1','198.18.0.1','198.51.100.1','203.0.113.1','224.0.0.1','240.0.0.1','::ffff:127.0.0.1']) expect(isPublicWebhookIPv4(ip)).toBe(false) })
  it('accepts public IPv4', () => { expect(isPublicWebhookIPv4('8.8.8.8')).toBe(true); expect(isPublicWebhookIPv4('1.1.1.1')).toBe(true) })
  it('signs the timestamp and exact bytes', () => { expect(signWebhook('key','123','{}')).toBe('v1='+createHmac('sha256','key').update('123.{}').digest('hex')); expect(signWebhook('key','124','{}')).not.toBe(signWebhook('key','123','{}')) })
  it('retries transient failures only', () => { for (const s of [0,408,425,429,500,503]) expect(retryWebhook(s)).toBe(true); for (const s of [200,301,403,404]) expect(retryWebhook(s)).toBe(false) })
})
