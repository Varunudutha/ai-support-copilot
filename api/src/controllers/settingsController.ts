import type { Request, Response } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import {
  WorkspaceSettings,
  WebhookEndpoint,
  WebhookDeliveryLog,
  Integration,
  EmailTemplate,
  UserNotificationPreference,
} from '../models/Settings.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { AppError } from '../utils/appError.js'
import { randomBytes } from 'node:crypto'
import { env } from '../config/env.js'
import { parseWebhookUrl, webhookEvents } from '../services/webhookSecurity.js'
import { enqueueWebhook } from '../services/webhookDelivery.js'
import { isValidTimezone, notificationPreferencesPatch } from '../services/settingsValidation.js'

const workspaceSettingsSchema = z.object({
  workspaceName: z.string().trim().max(100).optional(),
  workspaceDescription: z.string().trim().max(500).optional(),
  timezone: z.string().trim().max(50).refine(isValidTimezone, 'Invalid timezone').optional(),
  language: z.string().trim().max(10).optional(),
  dateFormat: z.string().trim().max(20).optional(),
  timeFormat: z.enum(['12h', '24h']).optional(),

  emailFromName: z.string().trim().max(100).optional(),
  emailFromAddress: z.string().trim().email().max(254).optional().nullable(),
  emailReplyToAddress: z.string().trim().email().max(254).optional().nullable(),
  emailSignature: z.string().trim().max(2000).optional(),

  notifyNewConversation: z.boolean().optional(),
  notifyConversationAssigned: z.boolean().optional(),
  notifyConversationEscalated: z.boolean().optional(),
  notifyConversationResolved: z.boolean().optional(),
  notifyCustomerSatisfaction: z.boolean().optional(),
  notifyAiFeedback: z.boolean().optional(),
  notifyTicketActivity: z.boolean().optional(),
  notifyDailyDigest: z.boolean().optional(),
  notifyWeeklyReport: z.boolean().optional(),

  sessionTimeoutMinutes: z.number().int().min(15).max(1440).optional(),
  requireMfa: z.boolean().optional(),
  allowedIpRanges: z.array(z.string().trim().max(50)).optional(),
  passwordMinLength: z.number().int().min(8).max(128).optional(),
  passwordRequireUppercase: z.boolean().optional(),
  passwordRequireLowercase: z.boolean().optional(),
  passwordRequireNumbers: z.boolean().optional(),
  passwordRequireSpecialChars: z.boolean().optional(),

  logoUrl: z.string().trim().url().max(500).optional().nullable(),
  faviconUrl: z.string().trim().url().max(500).optional().nullable(),
  primaryColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  secondaryColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).optional(),

  customDomain: z.string().trim().max(255).optional(),
  enableWidget: z.boolean().optional(),
  enableKnowledgeBase: z.boolean().optional(),
  enableAiAssistant: z.boolean().optional(),
  enableCustomerPortal: z.boolean().optional(),
  enableSatisfactionSurveys: z.boolean().optional(),
  enableAiFeedback: z.boolean().optional(),
  enableConversationExport: z.boolean().optional(),
  enableConversationImport: z.boolean().optional(),

  maxAgents: z.number().int().min(1).max(1000).optional(),
  maxKnowledgeDocuments: z.number().int().min(0).max(10000).optional(),
  maxStorageMb: z.number().int().min(0).max(100000).optional(),
  maxApiCallsPerMinute: z.number().int().min(10).max(10000).optional(),
})

const webhookDestination = z.string().trim().max(500).refine(value => parseWebhookUrl(value) !== null, 'Use a public HTTPS hostname on port 443')
const webhookEndpointSchema = z.object({
  name: z.string().trim().min(1).max(100), url: webhookDestination,
  events: z.array(z.enum(webhookEvents)).min(1).max(3), isActive: z.boolean().optional(),
  maxDeliveryAttempts: z.number().int().min(1).max(5).optional(),
  retryIntervalMinutes: z.number().int().min(1).max(1440).optional(),
}).strict()
const webhookUpdateSchema = webhookEndpointSchema.partial().refine(value => Object.keys(value).length > 0, 'No changes supplied')

const integrationSchema = z.object({
  type: z.enum(['slack', 'teams', 'email', 'webhook', 'zapier', 'custom']),
  name: z.string().trim().min(1).max(100),
  config: z.record(z.string(), z.unknown()).optional(),
  isActive: z.boolean().nullable().optional(),
  fieldMappings: z.record(z.string(), z.string()).optional(),
})

const integrationUpdateSchema = z.object({
  type: z.enum(['slack', 'teams', 'email', 'webhook', 'zapier', 'custom']).optional(),
  name: z.string().trim().min(1).max(100).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
  isActive: z.boolean().nullable().optional(),
  fieldMappings: z.record(z.string(), z.string()).optional(),
})

const emailTemplateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  subject: z.string().trim().max(200),
  htmlContent: z.string().max(50000).optional(),
  textContent: z.string().max(10000).optional(),
  variables: z.array(z.string().trim().max(50)).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().nullable().optional(),
})

const emailTemplateUpdateSchema = emailTemplateSchema.partial()

function requireWorkspace(request: Request) {
  if (!request.workspace) {
    throw new AppError('Workspace context is required', 400, 'WORKSPACE_REQUIRED')
  }
  return request.workspace
}

function requireObjectId(request: Request, param: string) {
  const id = request.params[param]
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(`${param} is invalid`, 400, `INVALID_${param.toUpperCase()}`)
  }
  return id
}

// ============ Workspace Settings ============

export const getWorkspaceSettings = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)

  let settings = await WorkspaceSettings.findOne({ workspaceId: workspace.id }).lean()

  if (!settings) {
    // Return defaults
    const now = new Date()
    settings = {
      _id: new mongoose.Types.ObjectId(),
      workspaceId: new mongoose.Types.ObjectId(workspace.id),
      workspaceName: '',
      workspaceDescription: '',
      timezone: 'UTC',
      language: 'en',
      dateFormat: 'YYYY-MM-DD',
      timeFormat: '24h',
      emailFromName: '',
      emailFromAddress: '',
      emailReplyToAddress: '',
      emailSignature: '',
      notifyNewConversation: true,
      notifyConversationAssigned: true,
      notifyConversationEscalated: true,
      notifyConversationResolved: true,
      notifyCustomerSatisfaction: true,
      notifyAiFeedback: true,
      notifyTicketActivity: true,
      notifyDailyDigest: false,
      notifyWeeklyReport: false,
      sessionTimeoutMinutes: 480,
      requireMfa: false,
      allowedIpRanges: [],
      passwordMinLength: 10,
      passwordRequireUppercase: true,
      passwordRequireLowercase: true,
      passwordRequireNumbers: true,
      passwordRequireSpecialChars: true,
      logoUrl: '',
      faviconUrl: '',
      primaryColor: '#5968e8',
      secondaryColor: '#4855d5',
      customDomain: '',
      customDomainVerified: false,
      customDomainVerificationToken: '',
      enableWidget: true,
      enableKnowledgeBase: true,
      enableAiAssistant: true,
      enableCustomerPortal: false,
      enableSatisfactionSurveys: true,
      enableAiFeedback: true,
      enableConversationExport: true,
      enableConversationImport: false,
      maxAgents: 10,
      maxKnowledgeDocuments: 100,
      maxStorageMb: 1000,
      maxApiCallsPerMinute: 60,
      createdAt: now,
      updatedAt: now,
      __v: 0,
    }
  }

  response.json(settings)
})

export const updateWorkspaceSettings = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  if (!request.authUser) {
    throw new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED')
  }

  const input = workspaceSettingsSchema.parse(request.body)

  const settings = await WorkspaceSettings.findOneAndUpdate(
    { workspaceId: workspace.id },
    { $set: { ...input, updatedAt: new Date() } },
    { new: true, upsert: true, runValidators: true },
  )

  response.json({
    message: 'Workspace settings updated successfully',
    settings,
  })
})

// Inventory exposes metadata only: never credentials, endpoint URLs or headers.
export const getSettingsInventory = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  const [integrations, webhooks] = await Promise.all([
    Integration.find({ workspaceId: workspace.id }).select('_id name type isActive').sort({ name: 1 }).limit(100).lean(),
    WebhookEndpoint.find({ workspaceId: workspace.id }).select('_id name isActive events').sort({ name: 1 }).limit(100).lean(),
  ])
  response.json({ integrations, webhooks })
})

// ============ Webhook Endpoints ============

const webhookProjection = 'name url events isActive maxDeliveryAttempts retryIntervalMinutes lastDeliveryAt lastDeliveryStatus lastDeliveryError createdAt updatedAt'
const deliveryProjection = 'event status attempt responseStatus responseTimeMs error createdAt completedAt nextAttemptAt'
export const listWebhookEndpoints = asyncHandler(async (request, response) => {
  const workspace = requireWorkspace(request)
  const webhooks = await WebhookEndpoint.find({ workspaceId: workspace.id }).select(webhookProjection).sort({ createdAt: -1 }).limit(100).lean()
  response.set('Cache-Control', 'no-store').json({ webhooks, deliveryEnabled: env.WEBHOOK_DELIVERY_ENABLED })
})
export const getWebhookEndpoint = asyncHandler(async (request, response) => {
  const workspace = requireWorkspace(request)
  const webhook = await WebhookEndpoint.findOne({ _id: requireObjectId(request, 'webhookId'), workspaceId: workspace.id }).select(webhookProjection).lean()
  if (!webhook) throw new AppError('Webhook not found', 404)
  response.set('Cache-Control', 'no-store').json({ webhook })
})
export const createWebhookEndpoint = asyncHandler(async (request, response) => {
  const workspace = requireWorkspace(request)
  const input = webhookEndpointSchema.parse(request.body)
  if (await WebhookEndpoint.countDocuments({ workspaceId: workspace.id }) >= 50) throw new AppError('Webhook endpoint limit reached', 409)
  const secret = randomBytes(32).toString('hex')
  const saved = await WebhookEndpoint.create({ ...input, workspaceId: workspace.id, secret, isActive: input.isActive ?? false, headers: {} })
  const webhook = await WebhookEndpoint.findOne({ _id: saved._id, workspaceId: workspace.id }).select(webhookProjection).lean()
  response.set('Cache-Control', 'no-store').status(201).json({ webhook, secret })
})
export const updateWebhookEndpoint = asyncHandler(async (request, response) => {
  const workspace = requireWorkspace(request)
  const input = webhookUpdateSchema.parse(request.body)
  const webhook = await WebhookEndpoint.findOneAndUpdate({ _id: requireObjectId(request, 'webhookId'), workspaceId: workspace.id }, { $set: { ...input, updatedAt: new Date() } }, { new: true, runValidators: true }).select(webhookProjection).lean()
  if (!webhook) throw new AppError('Webhook not found', 404)
  response.set('Cache-Control', 'no-store').json({ webhook })
})
export const deleteWebhookEndpoint = asyncHandler(async (request, response) => {
  const workspace = requireWorkspace(request)
  const result = await WebhookEndpoint.deleteOne({ _id: requireObjectId(request, 'webhookId'), workspaceId: workspace.id })
  if (!result.deletedCount) throw new AppError('Webhook not found', 404)
  response.json({ message: 'Webhook deleted. Undelivered jobs will fail without sending.' })
})
export const rotateWebhookSecret = asyncHandler(async (request, response) => {
  const workspace = requireWorkspace(request)
  const secret = randomBytes(32).toString('hex')
  const webhook = await WebhookEndpoint.findOneAndUpdate({ _id: requireObjectId(request, 'webhookId'), workspaceId: workspace.id }, { $set: { secret, secretRotationAt: new Date(), updatedAt: new Date() } }, { new: true }).select(webhookProjection).lean()
  if (!webhook) throw new AppError('Webhook not found', 404)
  response.set('Cache-Control', 'no-store').json({ webhook, secret })
})
export const getWebhookDeliveryLogs = asyncHandler(async (request, response) => {
  const workspace = requireWorkspace(request)
  const webhookId = requireObjectId(request, 'webhookId')
  const { page, limit } = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).parse(request.query)
  const filter = { workspaceId: workspace.id, webhookId }
  const [logs, total] = await Promise.all([WebhookDeliveryLog.find(filter).select(deliveryProjection).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), WebhookDeliveryLog.countDocuments(filter)])
  response.set('Cache-Control', 'no-store').json({ logs, pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } })
})
export const testWebhookEndpoint = asyncHandler(async (request, response) => {
  const workspace = requireWorkspace(request)
  if (!env.WEBHOOK_DELIVERY_ENABLED) throw new AppError('Outbound webhook delivery is disabled on this server', 503, 'WEBHOOK_DISABLED')
  const webhook = await WebhookEndpoint.findOneAndUpdate({ _id: requireObjectId(request, 'webhookId'), workspaceId: workspace.id, isActive: true, $or: [{ lastTestAt: null }, { lastTestAt: { $lte: new Date(Date.now() - 60000) } }] }, { $set: { lastTestAt: new Date() } }, { new: true }).lean()
  if (!webhook) throw new AppError('Active endpoint required; tests are limited to one per minute', 429)
  const job = await enqueueWebhook(workspace.id, webhook, 'webhook.test', { message: 'Test event from AI Support Copilot' })
  response.status(202).json({ message: 'Test queued. Refresh delivery history for its result.', deliveryId: String(job._id) })
})

// ============ Integrations ============

export const listIntegrations = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)

  const integrations = await Integration.find({ workspaceId: workspace.id })
    .sort({ createdAt: -1 })
    .lean()

  // Don't return credentials
  const safeIntegrations = integrations.map((i) => {
    const { credentials, ...rest } = i
    return rest
  })

  response.json({ integrations: safeIntegrations })
})

export const getIntegration = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  const integrationId = requireObjectId(request, 'integrationId')

  const integration = await Integration.findOne({
    _id: integrationId,
    workspaceId: workspace.id,
  }).lean()

  if (!integration) {
    throw new AppError('Integration not found', 404, 'INTEGRATION_NOT_FOUND')
  }

  const { credentials, ...safeIntegration } = integration
  response.json({ integration: safeIntegration })
})

export const createIntegration = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  if (!request.authUser) {
    throw new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED')
  }

  const input = integrationSchema.parse(request.body)

  const integration = await Integration.create({
    workspaceId: workspace.id,
    type: input.type,
    name: input.name,
    config: input.config ?? {},
    credentials: {},
    isActive: input.isActive ?? false,
    fieldMappings: input.fieldMappings ?? {},
  })

  const { credentials, ...safeIntegration } = integration.toObject()
  response.status(201).json({
    message: 'Integration created successfully',
    integration: safeIntegration,
  })
})

export const updateIntegration = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  if (!request.authUser) {
    throw new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED')
  }

  const integrationId = requireObjectId(request, 'integrationId')
  const input = integrationUpdateSchema.parse(request.body)

  const integration = await Integration.findOneAndUpdate(
    { _id: integrationId, workspaceId: workspace.id },
    { $set: input },
    { new: true, runValidators: true },
  )

  if (!integration) {
    throw new AppError('Integration not found', 404, 'INTEGRATION_NOT_FOUND')
  }

  const { credentials, ...safeIntegration } = integration.toObject()
  response.json({
    message: 'Integration updated successfully',
    integration: safeIntegration,
  })
})

export const deleteIntegration = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  if (!request.authUser) {
    throw new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED')
  }

  const integrationId = requireObjectId(request, 'integrationId')

  const result = await Integration.deleteOne({
    _id: integrationId,
    workspaceId: workspace.id,
  })

  if (result.deletedCount === 0) {
    throw new AppError('Integration not found', 404, 'INTEGRATION_NOT_FOUND')
  }

  response.json({ message: 'Integration deleted successfully' })
})

export const testIntegration = asyncHandler(async (_request, _response) => {
  throw new AppError('Provider-specific integration tests are not implemented. Use signed webhooks for supported outbound events.', 501, 'INTEGRATION_NOT_IMPLEMENTED')
})

// ============ Email Templates ============

export const listEmailTemplates = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)

  const templates = await EmailTemplate.find({ workspaceId: workspace.id })
    .sort({ createdAt: -1 })
    .lean()

  response.json({ templates })
})

export const getEmailTemplate = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  const templateId = requireObjectId(request, 'templateId')

  const template = await EmailTemplate.findOne({
    _id: templateId,
    workspaceId: workspace.id,
  }).lean()

  if (!template) {
    throw new AppError('Email template not found', 404, 'TEMPLATE_NOT_FOUND')
  }

  response.json({ template })
})

export const createEmailTemplate = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  if (!request.authUser) {
    throw new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED')
  }

  const input = emailTemplateSchema.parse(request.body)

  // If this is default, unset other defaults
  if (input.isDefault) {
    await EmailTemplate.updateMany(
      { workspaceId: workspace.id, isDefault: true },
      { $set: { isDefault: false } },
    )
  }

  const template = await EmailTemplate.create({
    workspaceId: workspace.id,
    name: input.name,
    subject: input.subject,
    htmlContent: input.htmlContent ?? '',
    textContent: input.textContent ?? '',
    variables: input.variables ?? [],
    isDefault: input.isDefault ?? false,
    isActive: input.isActive ?? true,
  })

  response.status(201).json({
    message: 'Email template created successfully',
    template,
  })
})

export const updateEmailTemplate = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  if (!request.authUser) {
    throw new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED')
  }

  const templateId = requireObjectId(request, 'templateId')
  const input = emailTemplateUpdateSchema.parse(request.body)

  if (input.isDefault) {
    await EmailTemplate.updateMany(
      { workspaceId: workspace.id, isDefault: true, _id: { $ne: templateId } },
      { $set: { isDefault: false } },
    )
  }

  const template = await EmailTemplate.findOneAndUpdate(
    { _id: templateId, workspaceId: workspace.id },
    { $set: input },
    { new: true, runValidators: true },
  )

  if (!template) {
    throw new AppError('Email template not found', 404, 'TEMPLATE_NOT_FOUND')
  }

  response.json({
    message: 'Email template updated successfully',
    template,
  })
})

export const deleteEmailTemplate = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  if (!request.authUser) {
    throw new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED')
  }

  const templateId = requireObjectId(request, 'templateId')

  const template = await EmailTemplate.findOne({
    _id: templateId,
    workspaceId: workspace.id,
  })

  if (!template) {
    throw new AppError('Email template not found', 404, 'TEMPLATE_NOT_FOUND')
  }

  if (template.isDefault) {
    throw new AppError('Cannot delete default template', 409, 'CANNOT_DELETE_DEFAULT_TEMPLATE')
  }

  await EmailTemplate.deleteOne({ _id: templateId, workspaceId: workspace.id })

  response.json({ message: 'Email template deleted successfully' })
})

// ============ User Notification Preferences ============

export const getUserNotificationPreferences = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  if (!request.authUser) {
    throw new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED')
  }

  let prefs = await UserNotificationPreference.findOne({
    userId: request.authUser.id,
    workspaceId: workspace.id,
  }).lean()

  if (!prefs) {
    // Return defaults
    const now = new Date()
    prefs = {
      _id: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(request.authUser.id),
      workspaceId: new mongoose.Types.ObjectId(workspace.id),
      emailNewConversation: true,
      emailConversationAssigned: true,
      emailConversationEscalated: true,
      emailConversationResolved: true,
      emailCustomerSatisfaction: true,
      emailAiFeedback: true,
      emailDailyDigest: false,
      emailWeeklyReport: false,
      inAppNewConversation: true,
      inAppConversationAssigned: true,
      inAppConversationEscalated: true,
      inAppConversationResolved: true,
      inAppCustomerSatisfaction: true,
      inAppAiFeedback: true,
      inAppTicketActivity: true,
      pushNewConversation: false,
      pushConversationAssigned: false,
      pushConversationEscalated: false,
      createdAt: now,
      updatedAt: now,
      __v: 0,
    }
  }

  response.json({ preferences: prefs })
})

export const updateUserNotificationPreferences = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  if (!request.authUser) {
    throw new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED')
  }

  const updates = notificationPreferencesPatch.parse(request.body)

  const prefs = await UserNotificationPreference.findOneAndUpdate(
    { userId: request.authUser.id, workspaceId: workspace.id },
    { $set: { ...updates, updatedAt: new Date() } },
    { new: true, upsert: true, runValidators: true },
  )

  response.json({
    message: 'Notification preferences updated successfully',
    preferences: prefs,
  })
})