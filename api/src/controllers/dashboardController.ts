import type { Request, Response } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { Conversation } from '../models/Conversation.js'
import { Customer } from '../models/Customer.js'
import { Message } from '../models/Message.js'
import { KnowledgeDocument } from '../models/KnowledgeDocument.js'
import { Membership } from '../models/Membership.js'
import { dashboardPeriod, fillDailyCounts } from '../services/dashboardPeriod.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { AppError } from '../utils/appError.js'

const querySchema = z.object({ days: z.enum(['7', '30', '90']).default('30') })

export const getLiveDashboard = asyncHandler(async (request: Request, response: Response) => {
  if (!request.workspace) throw new AppError('Workspace context is required', 400)
  const workspaceId = new mongoose.Types.ObjectId(request.workspace.id)
  const { days: rawDays } = querySchema.parse(request.query)
  const days = rawDays === '7' ? 7 : rawDays === '90' ? 90 : 30
  const period = dashboardPeriod(days)
  const dateFilter = { workspaceId, createdAt: { $gte: period.start, $lt: period.end } }

  const daily = (start: Date, end: Date) => Conversation.aggregate<{ _id: string; count: number }>([
    { $match: { workspaceId, createdAt: { $gte: start, $lt: end } } },
    { $group: { _id: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: 'UTC' } }, count: { $sum: 1 } } },
  ])

  const [currentRows, previousRows, statusRows, aiMessages, customers, documents, readyDocuments, activeAgents, recent] = await Promise.all([
    daily(period.start, period.end),
    daily(period.previousStart, period.start),
    Conversation.aggregate<{ _id: string; count: number }>([
      { $match: dateFilter },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Message.countDocuments({ ...dateFilter, senderType: 'assistant' }),
    Customer.countDocuments({ workspaceId }),
    KnowledgeDocument.countDocuments({ workspaceId }),
    KnowledgeDocument.countDocuments({ workspaceId, status: 'ready' }),
    Membership.countDocuments({ workspaceId, status: 'active', role: { $in: ['owner', 'admin', 'agent'] } }),
    Conversation.find({ workspaceId }).sort({ lastMessageAt: -1, _id: -1 }).limit(8)
      .select('customerId subject channel status lastMessageAt').lean(),
  ])
  const people = await Customer.find({ workspaceId, _id: { $in: recent.map(c => c.customerId) } })
    .select('displayName email').lean()
  const peopleById = new Map(people.map(person => [String(person._id), person]))
  const current = fillDailyCounts(period.currentDates, currentRows)
  const previous = fillDailyCounts(period.previousDates, previousRows)
  const statuses = Object.fromEntries(statusRows.map(row => [row._id, row.count]))
  response.set('Cache-Control', 'no-store')
  response.json({
    days,
    timezone: 'UTC',
    generatedAt: new Date().toISOString(),
    total: current.reduce((sum, count) => sum + count, 0),
    previousTotal: previous.reduce((sum, count) => sum + count, 0),
    status: { open: statuses.open ?? 0, pending: statuses.pending ?? 0, closed: statuses.closed ?? 0 },
    aiMessages, customers, documents, readyDocuments, activeAgents,
    chart: { dates: period.currentDates, current, previous },
    recent: recent.map(item => {
      const person = peopleById.get(String(item.customerId))
      return { id: String(item._id), customer: person?.displayName ?? 'Unknown customer',
        email: person?.email ?? '', subject: item.subject ?? 'Untitled conversation',
        channel: item.channel, status: item.status, lastMessageAt: item.lastMessageAt }
    }),
  })
})
