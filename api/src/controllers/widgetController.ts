import type { Request, Response } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { env } from '../config/env.js'
import { WidgetConfig } from '../models/WidgetConfig.js'
import { Workspace } from '../models/Workspace.js'
import { Conversation } from '../models/Conversation.js'
import { Message } from '../models/Message.js'
import { Customer } from '../models/Customer.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { AppError } from '../utils/appError.js'
import { generateConversationReply } from './conversationController.js'
import { publishWebhook } from '../services/webhookDelivery.js'
import { publishNotification } from '../services/notificationService.js'
import { isWidgetOriginAllowed, newVisitorToken, parseVisitorToken, visitorTokenHash, WIDGET_SESSION_MS } from '../services/widgetSecurity.js'
import { consumeWidgetQuota } from '../services/widgetQuota.js'

const id = z.string().regex(/^[a-fA-F0-9]{24}$/)
const content = z.string().trim().min(1).max(2000)
const createSchema = z.object({ customer: z.object({ displayName: z.string().trim().min(1).max(100), email: z.string().trim().email().max(254).optional().nullable() }).strict(), initialMessage: content }).strict()
const sendSchema = z.object({ content }).strict()

async function available(request: Request) {
  if (!env.PUBLIC_WIDGET_ENABLED) throw new AppError('Widget temporarily unavailable', 503, 'WIDGET_DISABLED')
  const workspaceId = id.parse(request.params.workspaceId).toLowerCase()
  const [config, workspace] = await Promise.all([
    WidgetConfig.findOne({ workspaceId, enabled: true }).lean(), Workspace.exists({ _id: workspaceId, status: 'active' }),
  ])
  if (!config || !workspace) throw new AppError('Widget unavailable', 404, 'WIDGET_NOT_AVAILABLE')
  const origin = request.get('Origin')
  if (!origin || !isWidgetOriginAllowed(origin, config.allowedOrigins)) throw new AppError('Website origin not allowed', 403, 'ORIGIN_NOT_ALLOWED')
  return { workspaceId, config, origin }
}

export const widgetCors = asyncHandler(async (request, response, next) => {
  response.vary('Origin')
  response.set('Cache-Control', 'no-store')
  const { origin } = await available(request)
  response.set('Access-Control-Allow-Origin', origin)
  response.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  response.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  // No cookies or dashboard credentials are accepted by the public widget.
  if (request.method === 'OPTIONS') { response.status(204).end(); return }
  next()
})

async function visitorFilter(request: Request, workspaceId: string, origin: string) {
  const conversationId = id.parse(request.params.conversationId).toLowerCase()
  const token = parseVisitorToken(request.get('Authorization'))
  if (!token) throw new AppError('Visitor session required', 401, 'WIDGET_SESSION_REQUIRED')
  return { _id: conversationId, workspaceId, channel: 'widget' as const, widgetOrigin: origin, widgetTokenHash: visitorTokenHash(token), widgetExpiresAt: { $gt: new Date() } }
}

async function publicView(response: Response, workspaceId: string, conversationId: string, status = 200, token?: string) {
  const [conversation, messages] = await Promise.all([
    Conversation.findOne({ _id: conversationId, workspaceId, channel: 'widget' }).select('status').lean(),
    Message.find({ workspaceId, conversationId, senderType: { $in: ['customer', 'assistant', 'agent'] } }).select('senderType content createdAt').sort({ createdAt: -1, _id: -1 }).limit(100).lean(),
  ])
  if (!conversation) throw new AppError('Conversation not found', 404)
  response.status(status).json({ conversation: { id: String(conversation._id), status: conversation.status }, messages: messages.reverse().map(m => ({ id: String(m._id), senderType: m.senderType, content: m.content, createdAt: m.createdAt })), ...(token ? { visitorToken: token } : {}) })
}

export const getWidgetConfig = asyncHandler(async (request, response) => {
  const { config } = await available(request)
  response.json({ title: config.title, subtitle: config.subtitle, primaryColor: config.primaryColor, position: config.position, theme: config.theme, greetingMessage: config.greetingMessage, offlineMessage: config.offlineMessage, requireEmail: config.requireEmail, showAgentAvatar: config.showAgentAvatar })
})

export const createPublicConversation = asyncHandler(async (request, response) => {
  const { workspaceId, config, origin } = await available(request)
  const input = createSchema.parse(request.body)
  if (config.requireEmail && !input.customer.email) throw new AppError('Email address is required', 400, 'WIDGET_EMAIL_REQUIRED')
  const ip = request.ip || request.socket.remoteAddress || 'unknown'
  await consumeWidgetQuota(workspaceId, 'starts-ip', ip, 3600000, config.rateLimit?.maxConversationsPerHour ?? 5)
  await consumeWidgetQuota(workspaceId, 'starts-workspace', 'all', 3600000, 200)
  const token = newVisitorToken()
  const conversationId = new mongoose.Types.ObjectId()
  const customerId = new mongoose.Types.ObjectId()
  const now = new Date()
  const session = await mongoose.startSession()
  try {
    await session.withTransaction(async () => {
      // An anonymous claimed email is NOT a verified customer identity. Do not merge CRM records.
      await new Customer({ _id: customerId, workspaceId, displayName: input.customer.displayName, email: null, externalId: null, source: 'widget', notes: input.customer.email ? `Unverified visitor contact email: ${input.customer.email}` : null, firstConversationAt: now, lastConversationAt: now, conversationCount: 1, totalMessages: 1 }).save({ session })
      await new Conversation({ _id: conversationId, workspaceId, channel: 'widget', customerId, widgetTokenHash: visitorTokenHash(token), widgetOrigin: origin, widgetExpiresAt: new Date(now.getTime() + WIDGET_SESSION_MS), lastMessageAt: now, messageCount: 1 }).save({ session })
      await new Message({ workspaceId, conversationId, senderType: 'customer', senderId: null, content: input.initialMessage, citations: [], createdAt: now }).save({ session })
    })
  } finally { await session.endSession() }
  const snapshot = await Conversation.findOne({ _id: conversationId, workspaceId })
  if (snapshot) await generateConversationReply(workspaceId, String(conversationId), input.initialMessage, snapshot)
  await publishWebhook(workspaceId, 'conversation.created', { conversationId: String(conversationId), channel: 'widget' })
  await publishNotification(workspaceId, 'conversation.created', String(conversationId), 'created')
  await publicView(response, workspaceId, String(conversationId), 201, token)
})

export const sendPublicMessage = asyncHandler(async (request, response) => {
  const { workspaceId, config, origin } = await available(request)
  const filter = await visitorFilter(request, workspaceId, origin)
  const input = sendSchema.parse(request.body)
  const existing = await Conversation.findOne(filter).select('status').lean()
  if (!existing) throw new AppError('Visitor session invalid or expired', 401, 'WIDGET_SESSION_INVALID')
  if (existing.status === 'closed') throw new AppError('Conversation is closed', 409, 'CONVERSATION_CLOSED')
  await consumeWidgetQuota(workspaceId, 'messages-session', filter._id, 60000, config.rateLimit?.maxMessagesPerMinute ?? 10)
  await consumeWidgetQuota(workspaceId, 'messages-workspace', 'all', 60000, 120)
  const session = await mongoose.startSession()
  const now = new Date()
  try {
    const snapshot = await session.withTransaction(async () => {
      const updated = await Conversation.findOneAndUpdate({ ...filter, widgetExpiresAt: { $gt: new Date() }, status: { $ne: 'closed' } }, { $max: { lastMessageAt: now }, $inc: { messageCount: 1 } }, { new: true, session })
      if (!updated) throw new AppError('Conversation unavailable', 409, 'CONVERSATION_UNAVAILABLE')
      await new Message({ workspaceId, conversationId: filter._id, senderType: 'customer', senderId: null, content: input.content, citations: [], createdAt: now }).save({ session })
      await Customer.updateOne({ _id: updated.customerId, workspaceId }, { $inc: { totalMessages: 1 }, $max: { lastConversationAt: now } }, { session })
      return updated
    })
    // M13.01 compares the transaction snapshot before committing a reply.
    if (snapshot && snapshot.lastMessageAt.getTime() === now.getTime()) await generateConversationReply(workspaceId, filter._id, input.content, snapshot)
  } finally { await session.endSession() }
  await publicView(response, workspaceId, filter._id, 201)
})

export const getPublicConversation = asyncHandler(async (request, response) => {
  const { workspaceId, origin } = await available(request)
  const filter = await visitorFilter(request, workspaceId, origin)
  if (!await Conversation.exists(filter)) throw new AppError('Visitor session invalid or expired', 401, 'WIDGET_SESSION_INVALID')
  await publicView(response, workspaceId, filter._id)
})
