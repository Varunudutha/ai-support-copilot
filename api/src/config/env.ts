import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config()

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  WEBHOOK_DELIVERY_ENABLED: z.enum(['true', 'false']).default('false').transform(v => v === 'true'),
  PUBLIC_WIDGET_ENABLED: z.enum(['true', 'false']).default('false').transform(v => v === 'true'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(1).default(0),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/ai_support_copilot'),
  FRONTEND_ORIGIN: z.string().url().default('http://localhost:5173'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must contain at least 32 characters'),
  ACCESS_TOKEN_TTL: z.string().regex(/^\d+[smhd]$/, 'Use a duration such as 15m or 1h').default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  COOKIE_DOMAIN: z.string().optional(),
  AI_SERVICE_URL: z.string().url().default('http://127.0.0.1:8000'),
  AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(120000),
  OLLAMA_BASE_URL: z.string().url().default('http://127.0.0.1:11434'),
  OLLAMA_MODEL: z.string().trim().min(1).default('qwen2.5:1.5b-instruct'),
  OLLAMA_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(180000),
  OLLAMA_KEEP_ALIVE: z.string().trim().min(1).default('5m'),
})

const parsed = envSchema.safeParse(process.env)
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors)
  throw new Error('Invalid environment configuration')
}

export const env = parsed.data

if (env.COOKIE_SAME_SITE === 'none' && !env.COOKIE_SECURE) {
  throw new Error('COOKIE_SECURE must be true when COOKIE_SAME_SITE=none')
}
if (env.NODE_ENV === 'production' && (!env.COOKIE_SECURE || env.JWT_ACCESS_SECRET.startsWith('replace-this'))) {
  throw new Error('Production requires COOKIE_SECURE=true and a real JWT_ACCESS_SECRET')
}