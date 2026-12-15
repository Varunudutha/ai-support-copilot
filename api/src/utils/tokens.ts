import { createHash, randomBytes } from 'node:crypto'
import jwt, { type SignOptions } from 'jsonwebtoken'
import { env } from '../config/env.js'
import { isSessionAccessPayload } from '../services/securityPolicy.js'

export interface AccessTokenPayload {
  sub: string
  sid: string
  typ: 'access'
}

export function createAccessToken(userId: string, sessionId: string): string {
  return jwt.sign(
    { typ: 'access', sid: sessionId } satisfies Omit<AccessTokenPayload, 'sub'>,
    env.JWT_ACCESS_SECRET,
    { subject: userId, algorithm: 'HS256', issuer: 'ai-support-copilot', audience: 'copilot-dashboard', expiresIn: env.ACCESS_TOKEN_TTL as SignOptions['expiresIn'] },
  )
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'], issuer: 'ai-support-copilot', audience: 'copilot-dashboard' })
  if (!isSessionAccessPayload(payload) || typeof (payload as { exp?: unknown }).exp !== 'number') {
    throw new Error('Invalid access token')
  }
  return { sub: payload.sub, sid: payload.sid, typ: 'access' }
}

export function createRefreshToken(): string {
  return randomBytes(48).toString('base64url')
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
