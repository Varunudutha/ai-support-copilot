import type { Request } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { Customer } from '../models/Customer.js'
import { Conversation } from '../models/Conversation.js'
import { Message } from '../models/Message.js'
import { canConvertConversation, buildConversationTicketText, isDuplicateTicketError } from '../services/conversationTicketPolicy.js'
import { Membership } from '../models/Membership.js'
import { User } from '../models/User.js'
import { SupportTicket } from '../models/SupportTicket.js'
import { canAssignTicket, canEditTicket, canTransitionTicket, escapeTicketSearch, ticketPriorities, ticketStatuses, type TicketStatus } from '../services/ticketPolicy.js'
import { AppError } from '../utils/appError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { publishWebhook } from '../services/webhookDelivery.js'
import { publishNotification } from '../services/notificationService.js'

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier')
const createSchema = z.object({
  customerId: objectId,
  subject: z.string().trim().min(2).max(160),
  description: z.string().trim().min(1).max(8000),
  priority: z.enum(ticketPriorities).default('medium'),
  assignedTo: objectId.nullable().optional(),
}).strict()
const updateSchema = z.object({
  revision: z.number().int().min(0),
  status: z.enum(ticketStatuses).optional(),
  priority: z.enum(ticketPriorities).optional(),
  assignedTo: objectId.nullable().optional(),
  note: z.string().trim().min(1).max(3000).optional(),
}).strict()
const listSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(ticketStatuses).optional(),
  priority: z.enum(ticketPriorities).optional(),
  mine: z.enum(['true', 'false']).optional(),
})
function context(request: Request) {
  if (!request.workspace || !request.authUser) throw new AppError('Workspace access required', 403)
  return { workspace: request.workspace, actor: request.authUser }
}
function ticketId(request: Request) {
  const id = request.params.ticketId
  if (!mongoose.isValidObjectId(id)) throw new AppError('Invalid ticket ID', 400)
  return id
}
async function verifyAssignee(workspaceId: string, id: string) {
  const [member, user] = await Promise.all([
    Membership.exists({ workspaceId, userId: id, status: 'active', role: { $in: ['owner', 'admin', 'agent'] } }),
    User.exists({ _id: id, status: 'active' }),
  ])
  if (!member || !user) throw new AppError('Assignee must be an active support member of this workspace', 400, 'INVALID_TICKET_ASSIGNEE')
}

export const listTickets = asyncHandler(async (request, response) => {
  const { workspace, actor } = context(request)
  const query = listSchema.parse(request.query)
  const filter: Record<string, unknown> = { workspaceId: workspace.id }
  if (query.status) filter.status = query.status
  if (query.priority) filter.priority = query.priority
  if (query.mine === 'true') filter.assignedTo = actor.id
  if (query.search) {
    const pattern = new RegExp(escapeTicketSearch(query.search), 'i')
    filter.$or = [{ subject: pattern }, { customerName: pattern }]
  }
  const [tickets, total, counts] = await Promise.all([
    SupportTicket.find(filter).select('-activity -description').sort({ updatedAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    SupportTicket.countDocuments(filter),
    SupportTicket.aggregate<{ _id: string; count: number }>([
      { $match: { workspaceId: new mongoose.Types.ObjectId(workspace.id) } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ])
  response.json({ tickets, total, page: query.page, pages: Math.max(1, Math.ceil(total / query.limit)), counts: Object.fromEntries(counts.map(row => [row._id, row.count])) })
})

export const ticketOptions = asyncHandler(async (request, response) => {
  const { workspace } = context(request)
  const { search, page } = z.object({ search: z.string().trim().max(100).default(''), page: z.coerce.number().int().min(1).max(10000).default(1) }).parse(request.query)
  const filter: Record<string, unknown> = { workspaceId: workspace.id }
  if (search) {
    const pattern = new RegExp(escapeTicketSearch(search), 'i')
    filter.$or = [{ displayName: pattern }, { email: pattern }]
  }
  const [customers, total, members] = await Promise.all([
    Customer.find(filter).select('displayName email').sort({ displayName: 1, _id: 1 }).skip((page - 1) * 50).limit(50).lean(),
    Customer.countDocuments(filter),
    Membership.find({ workspaceId: workspace.id, status: 'active', role: { $in: ['owner', 'admin', 'agent'] } }).select('userId').lean(),
  ])
  const assignees = await User.find({ _id: { $in: members.map(member => member.userId) }, status: 'active' }).select('fullName').sort({ fullName: 1 }).lean()
  response.json({ customers, assignees, customerPages: Math.max(1, Math.ceil(total / 50)) })
})

export const getTicket = asyncHandler(async (request, response) => {
  const { workspace } = context(request)
  const ticket = await SupportTicket.findOne({ workspaceId: workspace.id, _id: ticketId(request) }).lean()
  if (!ticket) throw new AppError('Ticket not found', 404)
  response.json({ ticket })
})

export const createTicket = asyncHandler(async (request, response) => {
  const { workspace, actor } = context(request)
  const input = createSchema.parse(request.body)
  const assignee = input.assignedTo ?? null
  if (!canAssignTicket(workspace.role, actor.id, assignee)) throw new AppError('Agents can assign only to themselves', 403)
  if (assignee) await verifyAssignee(workspace.id, assignee)
  const customer = await Customer.findOne({ workspaceId: workspace.id, _id: input.customerId }).select('displayName').lean()
  if (!customer) throw new AppError('Customer not found in this workspace', 404)
  const ticket = await SupportTicket.create({
    workspaceId: workspace.id, customerId: customer._id, customerName: customer.displayName,
    subject: input.subject, description: input.description, priority: input.priority,
    assignedTo: assignee, createdBy: actor.id, status: 'open',
    activity: [{ actorId: actor.id, actorName: actor.fullName, at: new Date(), kind: 'created', message: assignee ? `Ticket created and assigned to ${assignee}` : 'Ticket created without an assignee' }],
  })
  await publishWebhook(workspace.id, 'ticket.created', { ticketId: String(ticket._id), status: ticket.status, priority: ticket.priority })
  await publishNotification(workspace.id, 'ticket.created', String(ticket._id), String(ticket.revision), ticket.assignedTo ? String(ticket.assignedTo) : null)
  response.status(201).json({ ticket })
})

export const updateTicket = asyncHandler(async (request, response) => {
  const { workspace, actor } = context(request)
  const input = updateSchema.parse(request.body)
  const filter = { workspaceId: workspace.id, _id: ticketId(request) }
  const existing = await SupportTicket.findOne(filter).lean()
  if (!existing) throw new AppError('Ticket not found', 404)
  if (existing.revision !== input.revision) throw new AppError('Ticket changed. Refresh and try again.', 409, 'TICKET_CONFLICT')
  if (!canEditTicket(workspace.role, actor.id, existing.assignedTo ? String(existing.assignedTo) : null)) throw new AppError('Ticket is assigned to another agent', 403)
  const set: Record<string, unknown> = {}
  const changes: string[] = []
  const now = new Date()
  if (input.status !== undefined && input.status !== existing.status) {
    if (!canTransitionTicket(existing.status as TicketStatus, input.status)) throw new AppError('Reopen this ticket before moving it to that status', 400)
    set.status = input.status
    changes.push(`Status: ${existing.status} → ${input.status}`)
    if (input.status === 'resolved') set.resolvedAt = now
    if (input.status === 'closed') set.closedAt = now
    if (input.status === 'open' || input.status === 'in_progress') { set.resolvedAt = null; set.closedAt = null }
  }
  if (input.priority !== undefined && input.priority !== existing.priority) {
    set.priority = input.priority
    changes.push(`Priority: ${existing.priority} → ${input.priority}`)
  }
  if (input.assignedTo !== undefined && input.assignedTo !== (existing.assignedTo ? String(existing.assignedTo) : null)) {
    if (!canAssignTicket(workspace.role, actor.id, input.assignedTo)) throw new AppError('Agents can assign only to themselves', 403)
    if (input.assignedTo) await verifyAssignee(workspace.id, input.assignedTo)
    set.assignedTo = input.assignedTo
    changes.push(`Assignment: ${existing.assignedTo ?? 'unassigned'} → ${input.assignedTo ?? 'unassigned'}`)
  }
  const activity = []
  if (changes.length) activity.push({ actorId: actor.id, actorName: actor.fullName, at: now, kind: 'updated', message: changes.join('; ') })
  if (input.note) activity.push({ actorId: actor.id, actorName: actor.fullName, at: now, kind: 'note', message: input.note })
  if (!activity.length) throw new AppError('No ticket changes supplied', 400)
  const ticket = await SupportTicket.findOneAndUpdate({ ...filter, revision: input.revision }, {
    $set: set, $inc: { revision: 1 }, $push: { activity: { $each: activity, $slice: -100 } },
  }, { new: true, runValidators: true }).lean()
  if (!ticket) throw new AppError('Ticket changed. Refresh and try again.', 409, 'TICKET_CONFLICT')
  await publishWebhook(workspace.id, 'ticket.updated', { ticketId: String(ticket._id), status: ticket.status, priority: ticket.priority })
  await publishNotification(workspace.id, 'ticket.updated', String(ticket._id), String(ticket.revision), ticket.assignedTo ? String(ticket.assignedTo) : null)
  response.json({ ticket })
})

// GET is read-only; creation requires the current workspace support role and a pending conversation.
const conversionSchema = z.object({ priority: z.enum(ticketPriorities).default('medium') }).strict()

export const getConversationTicket = asyncHandler(async (request, response) => {
  const { workspace } = context(request)
  const conversationId = objectId.parse(request.params.conversationId)
  const conversation = await Conversation.exists({ _id: conversationId, workspaceId: workspace.id })
  if (!conversation) throw new AppError('Conversation not found in this workspace', 404, 'CONVERSATION_NOT_FOUND')
  const ticket = await SupportTicket.findOne({ workspaceId: workspace.id, sourceConversationId: conversationId })
    .select('_id subject status priority').lean()
  response.json({ ticket })
})

export const convertConversationTicket = asyncHandler(async (request, response) => {
  const { workspace, actor } = context(request)
  const conversationId = objectId.parse(request.params.conversationId)
  const input = conversionSchema.parse(request.body)
  const conversation = await Conversation.findOne({ _id: conversationId, workspaceId: workspace.id }).lean()
  if (!conversation) throw new AppError('Conversation not found in this workspace', 404, 'CONVERSATION_NOT_FOUND')

  const linkedFilter = { workspaceId: workspace.id, sourceConversationId: conversation._id }
  // The read endpoint already permits workspace members to view linked tickets.
  // A repeated request must never change the existing ticket, even if the chat is now closed.
  const existing = await SupportTicket.findOne(linkedFilter).lean()
  if (existing) { response.json({ ticket: existing, created: false }); return }

  const assignee = conversation.assignedTo ? String(conversation.assignedTo) : null
  if (conversation.status !== 'pending') throw new AppError('Escalate the conversation to human support before creating a ticket', 409, 'CONVERSATION_NOT_PENDING')
  if (!canConvertConversation(workspace.role, actor.id, conversation.status, assignee)) throw new AppError('This conversation belongs to another agent', 403, 'CONVERSION_FORBIDDEN')
  if (assignee) await verifyAssignee(workspace.id, assignee)

  const [customer, message] = await Promise.all([
    Customer.findOne({ _id: conversation.customerId, workspaceId: workspace.id }).select('displayName').lean(),
    Message.findOne({ conversationId: conversation._id, workspaceId: workspace.id, senderType: 'customer' }).sort({ createdAt: -1, _id: -1 }).select('content').lean(),
  ])
  if (!customer) throw new AppError('The conversation customer no longer exists in this workspace', 409, 'CUSTOMER_NOT_FOUND')
  const text = buildConversationTicketText(conversation.subject, message?.content)
  // Recheck state after reads. This is not a multi-document transaction; a later
  // membership or assignment change can still occur before insertion.
  const stillEligible = await Conversation.exists({ _id: conversation._id, workspaceId: workspace.id, status: 'pending', assignedTo: assignee, customerId: customer._id })
  if (!stillEligible) throw new AppError('Conversation changed. Refresh and retry.', 409, 'CONVERSION_CONFLICT')
  try {
    // MongoDB's mandatory unique _id index provides idempotency even when
    // autoIndex is disabled. Ordinary manual tickets continue to use generated IDs.
    const ticket = await SupportTicket.create({
      _id: conversation._id, sourceConversationId: conversation._id,
      workspaceId: workspace.id, customerId: customer._id, customerName: customer.displayName,
      subject: text.subject, description: text.description, priority: input.priority,
      assignedTo: assignee, createdBy: actor.id, status: 'open',
      activity: [{ actorId: actor.id, actorName: actor.fullName, at: new Date(), kind: 'created', message: `Created from conversation ${conversationId}. Original conversation retained.` }],
    })
    await publishWebhook(workspace.id, 'ticket.created', { ticketId: String(ticket._id), status: ticket.status, priority: ticket.priority })
    await publishNotification(workspace.id, 'ticket.created', String(ticket._id), String(ticket.revision), ticket.assignedTo ? String(ticket.assignedTo) : null)
    response.status(201).json({ ticket, created: true })
  } catch (error) {
    if (!isDuplicateTicketError(error)) throw error
    const winner = await SupportTicket.findOne(linkedFilter).lean()
    if (!winner) throw new AppError('Ticket identifier conflict. Contact an administrator.', 409, 'TICKET_IDENTIFIER_CONFLICT')
    response.json({ ticket: winner, created: false })
  }
})
