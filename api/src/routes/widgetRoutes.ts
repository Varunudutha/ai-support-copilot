import { Router } from 'express'
import { getWidgetConfig, createPublicConversation, sendPublicMessage, getPublicConversation, widgetCors } from '../controllers/widgetController.js'
import { rateLimit } from 'express-rate-limit'
import { AppError } from '../utils/appError.js'
const router = Router({ mergeParams: true })
// Broad per-IP guard (per process); durable operation quotas are enforced in MongoDB.
router.use(rateLimit({ windowMs: 60000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false, handler: (_req, _res, next) => next(new AppError('Too many requests', 429, 'RATE_LIMITED')) }))
router.use(widgetCors)
router.get('/config', getWidgetConfig)
router.post('/conversations', createPublicConversation)
router.post('/conversations/:conversationId/messages', sendPublicMessage)
router.get('/conversations/:conversationId', getPublicConversation)
export default router
