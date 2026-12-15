import type { Request, Response } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { Conversation, conversationStatuses } from '../models/Conversation.js'
import { Message } from '../models/Message.js'
import { Customer } from '../models/Customer.js'
import { Membership } from '../models/Membership.js'
import { AIConfig } from '../models/AIConfig.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { AppError } from '../utils/appError.js'
import { publishWebhook } from '../services/webhookDelivery.js'
import { publishNotification } from '../services/notificationService.js'
import { generateRagAnswer, RAG_NO_ANSWER, type RagAnswer } from '../services/ragService.js'
import { decideHandoff, HANDOFF_MESSAGE, SERVICE_UNAVAILABLE_MESSAGE } from '../services/aiEscalationPolicy.js'

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(conversationStatuses).optional(),
})

export const createConversationSchema = z.object({
  customer: z.object({
    displayName: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(254).optional().nullable(),
    externalId: z.string().trim().min(1).max(160).optional().nullable(),
  }),
  subject: z.string().trim().max(160).optional().nullable(),
  initialMessage: z.string().trim().min(1).max(20_000),
})

export const sendConversationMessageSchema = z.object({
  content: z.string().trim().min(1).max(20_000),
  senderType: z.enum(['customer', 'agent']).default('customer'),
})

const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

const loadMoreQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.string().optional(),
})

const updateConversationSchema = z.object({
  status: z.enum(conversationStatuses).optional(),
  assignedTo: z.string().optional().nullable(),
})

function requireWorkspace(request: Request) {
  if (!request.workspace) {
    throw new AppError('Workspace context is required', 400, 'WORKSPACE_REQUIRED')
  }
  return request.workspace
}

function requireConversationId(request: Request) {
  const conversationId = request.params.conversationId
  if (!mongoose.isValidObjectId(conversationId)) {
    throw new AppError('Conversation identifier is invalid', 400, 'INVALID_CONVERSATION_ID')
  }
  return conversationId
}

async function withCustomers<T extends { customerId: unknown }>(
  workspaceId: string,
  conversations: T[],
) {
  const ids = [...new Set(
    conversations.map((item) => String(item.customerId))
      .filter((id) => mongoose.isValidObjectId(id))
  )]

  const customers = await Customer.find({
    workspaceId,
    _id: { $in: ids },
  }).select('displayName email externalId').lean()

  const customerMap = new Map(
    customers.map((customer) => [
      String(customer._id),
      {
        displayName: customer.displayName,
        email: customer.email ?? null,
        externalId: customer.externalId ?? null,
      },
    ])
  )

  return conversations.map((conversation) => ({
    ...conversation,
    customer: customerMap.get(String(conversation.customerId)) ?? {
      displayName: 'Unknown customer',
      email: null,
      externalId: null,
    },
  }))
}

export const listConversations = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  const { page, limit, status } = listQuerySchema.parse(request.query)
  const filter = { workspaceId: workspace.id, ...(status ? { status } : {}) }

  const [conversations, total] = await Promise.all([
    Conversation.find(filter).sort({ lastMessageAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Conversation.countDocuments(filter),
  ])

  response.json({
    conversations: await withCustomers(
      workspace.id, conversations
    ),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  })
})

export async function generateConversationReply(
  workspaceId: string,
  conversationId: string,
  content: string,
  conversation: { status: string; assignedTo?: unknown; messageCount: number; lastMessageAt: Date },
) {
  if (conversation.status !== 'open' || conversation.assignedTo) return null

  try {
    const aiConfig = await AIConfig.findOne({ workspaceId }).lean()
    let result: RagAnswer | null = null
    try {
      const maxHistory = aiConfig?.maxConversationHistory ?? 5
      const history = maxHistory > 0 ? await Message.find({ conversationId, workspaceId })
        .sort({ createdAt: -1, _id: -1 }).limit(maxHistory).lean() : []
      result = await generateRagAnswer(workspaceId, content, aiConfig?.maxSources ?? 5, {
        conversationHistory: history.reverse().map(msg => ({
          senderType: msg.senderType, content: msg.content, createdAt: msg.createdAt.toISOString(),
        })),
        aiConfig: aiConfig ?? undefined,
      })
    } catch (error) {
      // Do not expose internal service errors to customers.
      console.error('AI generation unavailable:', error instanceof Error ? error.name : 'unknown')
    }

    const handoff = decideHandoff(result ?? { grounded: false, unavailable: true }, aiConfig)
    const answer = handoff
      ? `${result ? (aiConfig?.fallbackMessage || RAG_NO_ANSWER) : SERVICE_UNAVAILABLE_MESSAGE} ${HANDOFF_MESSAGE}`
      : result?.answer || SERVICE_UNAVAILABLE_MESSAGE
    const citations = !handoff && result?.grounded ? result.citations : []

    // Atlas replica-set transactions keep the message and conversation update atomic.
    // Compare the input snapshot so a concurrent agent action or newer message wins.
    const session = await mongoose.startSession()
    try {
      const reply = await session.withTransaction(async () => {
        const now = new Date()
        const updated = await Conversation.findOneAndUpdate({
          _id: conversationId, workspaceId, status: 'open', assignedTo: null,
          messageCount: conversation.messageCount, lastMessageAt: conversation.lastMessageAt,
        }, {
          $set: { lastMessageAt: now, ...(handoff ? { status: 'pending' } : {}) },
          $inc: { messageCount: 1 },
        }, { new: true, session })
        if (!updated) return null
        return await new Message({
          workspaceId, conversationId, senderType: 'assistant', senderId: null,
          content: answer, citations,
          aiEvidenceScore: result?.confidence ?? null, aiHandoffReason: handoff,
          createdAt: now,
        }).save({ session })
      })
      if (reply && handoff) await publishNotification(workspaceId, 'conversation.escalated', conversationId, String(reply._id))
      return reply
    } finally {
      await session.endSession()
    }
  } catch (error) {
    // The already-persisted customer message remains available to support staff.
    console.error('Unable to persist AI reply:', error instanceof Error ? error.name : 'unknown')
    return null
  }
}

export const createConversation = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  if (!request.authUser) {
    throw new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED')
  }

  const input = createConversationSchema.parse(request.body)

  // Find or create customer
  const identityEmail = input.customer.email?.trim().toLowerCase()
  const identityExternalId = input.customer.externalId?.trim()

  const emailMatch = identityEmail
    ? await Customer.findOne({
        workspaceId: workspace.id,
        email: identityEmail,
      })
    : null

  const externalIdMatch = identityExternalId
    ? await Customer.findOne({
        workspaceId: workspace.id,
        externalId: identityExternalId,
      })
    : null

  if (
    emailMatch &&
    externalIdMatch &&
    !emailMatch._id.equals(externalIdMatch._id)
  ) {
    throw new AppError(
      'Customer identifiers match different records.',
      409,
      'CUSTOMER_IDENTITY_CONFLICT',
    )
  }

  let customer = emailMatch ?? externalIdMatch

  if (!customer) {
    customer = await Customer.create({
      workspaceId: workspace.id,
      displayName: input.customer.displayName,
      email: input.customer.email,
      externalId: input.customer.externalId,
      source: 'dashboard',
      firstConversationAt: new Date(),
      conversationCount: 0,
      totalMessages: 0,
    })
  }

  // Update customer stats
  customer.conversationCount += 1
  customer.lastConversationAt = new Date()
  await customer.save()

  const conversation = await Conversation.create({
    workspaceId: workspace.id,
    channel: 'dashboard',
    customerId: customer._id,
    subject: input.subject ?? null,
  })

  let savedMessageId: mongoose.Types.ObjectId | null = null

  try {
    const savedMessage = await new Message({
      workspaceId: workspace.id,
      conversationId: conversation._id,
      senderType: 'customer',
      senderId: null,
      content: input.initialMessage,
      citations: [],
    }).save()

    savedMessageId = savedMessage._id
    conversation.messageCount = 1
    conversation.lastMessageAt = savedMessage.createdAt
    await conversation.save()

    const aiMessage = await generateConversationReply(
      workspace.id,
      String(conversation._id),
      input.initialMessage,
      conversation,
    )

    const latest = await Conversation.findOne({ _id: conversation._id, workspaceId: workspace.id }).lean()

    await publishWebhook(workspace.id, 'conversation.created', { conversationId: String(conversation._id), channel: 'dashboard' })
    await publishNotification(workspace.id, 'conversation.created', String(conversation._id), 'created')
    response.status(201).json({
      message: 'Conversation created successfully',
      conversation: (await withCustomers(
        workspace.id, [latest ?? conversation.toObject()]
      ))[0],
      customer,
      messages: aiMessage
        ? [savedMessage, aiMessage]
        : [savedMessage],
    })
  } catch (error) {
    if (savedMessageId) {
      await Message.deleteOne({
        _id: savedMessageId,
        workspaceId: workspace.id,
      }).catch(() => undefined)
    }

    await Conversation.deleteOne({
      _id: conversation._id,
      workspaceId: workspace.id,
    }).catch(() => undefined)

    throw error
  }
})

export const getConversation = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  const conversationId = requireConversationId(request)
  const { limit } = historyQuerySchema.parse(request.query)

  const conversation = await Conversation.findOne({
    _id: conversationId,
    workspaceId: workspace.id,
  }).lean()

  if (!conversation) {
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND')
  }

  const messageFilter = { conversationId, workspaceId: workspace.id }
  const [messages, totalMessages] = await Promise.all([
    Message.find(messageFilter).sort({ createdAt: -1 }).limit(limit).lean(),
    Message.countDocuments(messageFilter),
  ])

  response.json({
    conversation: (await withCustomers(
      workspace.id, [conversation]
    ))[0],
    messages: messages.reverse(),
    pagination: { limit, total: totalMessages, hasMore: totalMessages > messages.length },
  })
})

export const loadConversationMessages = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  const conversationId = requireConversationId(request)
  const { limit, before } = loadMoreQuerySchema.parse(request.query)

  const conversation = await Conversation.findOne({
    _id: conversationId,
    workspaceId: workspace.id,
  }).select('_id')

  if (!conversation) {
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND')
  }

  const messageFilter: { conversationId: string; workspaceId: mongoose.Types.ObjectId; _id?: { $lt: mongoose.Types.ObjectId } } = { conversationId, workspaceId: new mongoose.Types.ObjectId(workspace.id) }
  if (before) {
    if (!mongoose.isValidObjectId(before)) {
      throw new AppError('Invalid message identifier', 400, 'INVALID_MESSAGE_ID')
    }
    messageFilter._id = { $lt: new mongoose.Types.ObjectId(before) }
  }

  const [messages, totalMessages] = await Promise.all([
    Message.find(messageFilter).sort({ createdAt: -1 }).limit(limit).lean(),
    Message.countDocuments({ conversationId, workspaceId: workspace.id }),
  ])

  response.json({
    messages: messages.reverse(),
    pagination: { limit, total: totalMessages, hasMore: totalMessages > messages.length },
  })
})

export const updateConversation = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  const conversationId = requireConversationId(request)
  const input = updateConversationSchema.parse(request.body)

  if (!request.authUser) {
    throw new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED')
  }

  const conversation = await Conversation.findOne({
    _id: conversationId,
    workspaceId: workspace.id,
  })

  if (!conversation) {
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND')
  }

  if (
    workspace.role === 'agent' &&
    conversation.assignedTo &&
    String(conversation.assignedTo) !== request.authUser.id
  ) {
    throw new AppError(
      'Conversation is assigned to another agent.',
      403,
      'ASSIGNMENT_FORBIDDEN',
    )
  }

  const updates: Record<string, unknown> = {}
  const systemMessages: Array<{
    workspaceId: string
    conversationId: string
    senderType: 'system'
    senderId: null
    content: string
    citations: []
  }> = []

  // Handle status change
  if (input.status && input.status !== conversation.status) {
    const oldStatus = conversation.status
    updates.status = input.status

    if (input.status === 'closed') {
      updates.closedAt = new Date()
      systemMessages.push({
        workspaceId: workspace.id.toString(),
        conversationId: conversation._id.toString(),
        senderType: 'system',
        senderId: null,
        content: `Conversation closed by ${request.authUser.fullName}.`,
        citations: [],
      })
    } else if (input.status === 'pending' && oldStatus === 'open') {
      systemMessages.push({
        workspaceId: workspace.id.toString(),
        conversationId: conversation._id.toString(),
        senderType: 'system',
        senderId: null,
        content: `Conversation escalated to human agent by ${request.authUser.fullName}.`,
        citations: [],
      })
    } else if (input.status === 'open' && oldStatus === 'pending') {
      systemMessages.push({
        workspaceId: workspace.id.toString(),
        conversationId: conversation._id.toString(),
        senderType: 'system',
        senderId: null,
        content: `Conversation returned to AI handling by ${request.authUser.fullName}.`,
        citations: [],
      })
    }
  }

  // Handle agent assignment
  if (input.assignedTo !== undefined) {
    if (input.assignedTo === null || input.assignedTo === '') {
      if (conversation.assignedTo) {
        systemMessages.push({
          workspaceId: workspace.id.toString(),
          conversationId: conversation._id.toString(),
          senderType: 'system',
          senderId: null,
          content: `Agent assignment removed by ${request.authUser.fullName}.`,
          citations: [],
        })
      }
      updates.assignedTo = null
    } else {
      const requestedAgentId = input.assignedTo === 'me'
        ? request.authUser.id
        : input.assignedTo

      if (!mongoose.isValidObjectId(requestedAgentId)) {
        throw new AppError('Invalid agent identifier', 400, 'INVALID_AGENT_ID')
      }

      const agentId = new mongoose.Types.ObjectId(requestedAgentId)

      const membership = await Membership.findOne({
        workspaceId: workspace.id,
        userId: agentId,
        status: 'active',
        role: { $in: ['owner', 'admin', 'agent'] },
      })

      if (!membership) {
        throw new AppError(
          'Agent is not an active support member of this workspace.',
          403,
          'INVALID_AGENT_MEMBERSHIP',
        )
      }

      if (
        workspace.role === 'agent' &&
        String(agentId) !== request.authUser.id
      ) {
        throw new AppError(
          'Agents can only assign conversations to themselves.',
          403,
          'ASSIGNMENT_FORBIDDEN',
        )
      }

      if (conversation.status === 'closed' || input.status === 'closed') {
        throw new AppError(
          'Cannot assign a closed conversation.',
          409,
          'CONVERSATION_CLOSED',
        )
      }
      if (!conversation.assignedTo || !conversation.assignedTo.equals(agentId)) {
        updates.assignedTo = agentId
        // If assigning an agent, set status to pending (human handling)
        if (conversation.status === 'open') {
          updates.status = 'pending'
        }
        systemMessages.push({
          workspaceId: workspace.id.toString(),
          conversationId: conversation._id.toString(),
          senderType: 'system',
          senderId: null,
          content: `Conversation assigned to agent by ${request.authUser.fullName}.`,
          citations: [],
        })
      }
    }
  }

  if (input.status === 'open') {
    updates.assignedTo = null
    updates.closedAt = null
    updates.status = 'open'
  }

  // Apply updates
  const updatedConversation = await Conversation.findOneAndUpdate(
    { _id: conversationId, workspaceId: workspace.id },
    { $set: updates },
    { new: true },
  )

  if (!updatedConversation) {
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND')
  }

  // Create system messages
  const savedSystemMessages = systemMessages.length > 0
    ? await Message.insertMany(systemMessages)
    : []

  if (systemMessages.length > 0) {

    await Conversation.findOneAndUpdate(
      { _id: conversationId, workspaceId: workspace.id },
      { $inc: { messageCount: systemMessages.length }, $set: { lastMessageAt: new Date() } },
    ).catch(() => undefined)
  }

  const notificationId = String(updatedConversation._id)
  const notificationVersion = String(updatedConversation.updatedAt.getTime())
  const notificationAssignee = updatedConversation.assignedTo ? String(updatedConversation.assignedTo) : null
  if (conversation.status !== updatedConversation.status && updatedConversation.status === 'pending' && !notificationAssignee) {
    await publishNotification(workspace.id, 'conversation.escalated', notificationId, notificationVersion)
  }
  if (notificationAssignee && notificationAssignee !== (conversation.assignedTo ? String(conversation.assignedTo) : null)) {
    await publishNotification(workspace.id, 'conversation.assigned', notificationId, notificationVersion, notificationAssignee)
  }
  if (conversation.status !== 'closed' && updatedConversation.status === 'closed') {
    await publishNotification(workspace.id, 'conversation.closed', notificationId, notificationVersion, notificationAssignee)
  }
  response.json({
    message: 'Conversation updated successfully',
    conversation: (await withCustomers(
      workspace.id, [updatedConversation.toObject()]
    ))[0],
    systemMessages: savedSystemMessages,
  })
})

export const sendConversationMessage = asyncHandler(async (request: Request, response: Response) => {
  const workspace = requireWorkspace(request)
  const conversationId = requireConversationId(request)
  const input = sendConversationMessageSchema.parse(request.body)

  const existing = await Conversation.findOne({
    _id: conversationId,
    workspaceId: workspace.id,
  }).select('_id status assignedTo')

  if (!existing) {
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND')
  }
  if (existing.status === 'closed') {
    throw new AppError('This conversation is closed', 409, 'CONVERSATION_CLOSED')
  }

  if (!request.authUser) {
    throw new AppError('Authentication required', 401)
  }

  if (
    input.senderType === 'agent' &&
    (
      existing.status !== 'pending' ||
      String(existing.assignedTo) !== request.authUser.id
    )
  ) {
    throw new AppError(
      'Assign this conversation to yourself before replying.',
      403,
      'AGENT_REPLY_FORBIDDEN',
    )
  }

  const savedMessage = await Message.create({
    workspaceId: workspace.id,
    conversationId,
    senderType: input.senderType,
    senderId: input.senderType === 'agent'
      ? request.authUser.id
      : null,
    content: input.content,
    citations: [],
  })

  const conversation = await Conversation.findOneAndUpdate(
    { _id: conversationId, workspaceId: workspace.id, status: { $ne: 'closed' } },
    { $set: { lastMessageAt: savedMessage.createdAt }, $inc: { messageCount: 1 } },
    { new: true },
  )

  if (!conversation) {
    await Message.deleteOne({ _id: savedMessage._id, workspaceId: workspace.id }).catch(() => undefined)
    throw new AppError('This conversation is no longer available', 409, 'CONVERSATION_UNAVAILABLE')
  }

  const aiMessage = input.senderType === 'customer'
    ? await generateConversationReply(
        workspace.id,
        conversationId,
        input.content,
        conversation,
      )
    : null

  const latest = await Conversation.findOne({ _id: conversationId, workspaceId: workspace.id }).lean()
  response.status(201).json({
    message: 'Message sent successfully',
    conversation: (await withCustomers(
      workspace.id, [latest ?? conversation.toObject()]
    ))[0],
    savedMessage,
    aiMessage: aiMessage ?? undefined,
  })
})
