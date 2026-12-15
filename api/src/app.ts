import express from 'express'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { env } from './config/env.js'
import authRoutes from './routes/authRoutes.js'
import workspaceRoutes from './routes/workspaceRoutes.js'
import ticketRoutes from './routes/ticketRoutes.js'
import notificationRoutes from './routes/notificationRoutes.js'
import teamRoutes from './routes/teamRoutes.js'
import knowledgeDocumentRoutes from './routes/knowledgeDocumentRoutes.js'
import conversationRoutes from './routes/conversationRoutes.js'
import widgetRoutes from './routes/widgetRoutes.js'
import widgetConfigRoutes from './routes/widgetConfigRoutes.js'
import customerRoutes from './routes/customerRoutes.js'
import aiConfigRoutes from './routes/aiConfigRoutes.js'
import analyticsRoutes from './routes/analyticsRoutes.js'
import settingsRoutes from './routes/settingsRoutes.js'
import operationsRoutes from './routes/operationsRoutes.js'
import { errorHandler, notFound } from './middleware/errorHandler.js'
import { AppError } from './utils/appError.js'

export const app = express()

app.disable('x-powered-by')
app.use('/api', (_request, response, next) => {
  response.setHeader('Cache-Control', 'no-store')
  next()
})
app.set('trust proxy', env.TRUST_PROXY_HOPS)
app.use(helmet())
const dashboardCors = cors({
  origin: env.FRONTEND_ORIGIN,
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Workspace-Id'],
})
app.use((request, response, next) => {
  // Public widget CORS is checked against the workspace's exact origin allowlist.
  if (/^\/api\/workspaces\/[^/]+\/widget(?:\/|$)/i.test(request.path)) return next()
  dashboardCors(request, response, next)
})
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', service: 'ai-support-copilot-api' })
})

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_request, _response, next) => next(new AppError('Too many authentication attempts. Please try again later.', 429, 'RATE_LIMITED')),
})

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false,
  handler: (_request, _response, next) => next(new AppError('Too many refresh attempts. Please sign in again later.', 429, 'RATE_LIMITED')),
})
app.use('/api/auth/login', authLimiter)
app.use('/api/auth/register', authLimiter)
app.use('/api/auth/refresh', refreshLimiter)
app.use('/api/auth', authRoutes)
app.use('/api/workspaces/:workspaceId/knowledge-documents', knowledgeDocumentRoutes)
app.use('/api/workspaces/:workspaceId/conversations', conversationRoutes)
app.use('/api/workspaces/:workspaceId/widget', widgetRoutes)
app.use('/api/workspaces/:workspaceId/widget-config', widgetConfigRoutes)
app.use('/api/workspaces/:workspaceId/customers', customerRoutes)
app.use('/api/workspaces/:workspaceId/ai-config', aiConfigRoutes)
app.use('/api/workspaces/:workspaceId/analytics', analyticsRoutes)
app.use('/api/workspaces/:workspaceId/settings', settingsRoutes)
app.use('/api/workspaces/:workspaceId/operations', operationsRoutes)
app.use('/api/workspaces/:workspaceId/team', teamRoutes)
app.use('/api/workspaces/:workspaceId/tickets', ticketRoutes)
app.use('/api/workspaces/:workspaceId/notifications', notificationRoutes)
app.use('/api/workspaces', workspaceRoutes)
app.use(notFound)
app.use(errorHandler)
