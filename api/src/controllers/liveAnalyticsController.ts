import type { Request, Response } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { Conversation } from '../models/Conversation.js'
import { Message } from '../models/Message.js'
import { dashboardPeriod } from '../services/dashboardPeriod.js'
import { summarizeAnalytics, type ConversationRow, type MessageRow } from '../services/liveAnalytics.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { AppError } from '../utils/appError.js'

const querySchema = z.object({ days: z.enum(['7', '30', '90']).default('30') })

export const getLiveAnalytics = asyncHandler(async (request: Request, response: Response) => {
  if (!request.workspace) throw new AppError('Workspace context is required', 400)
  const workspaceId = new mongoose.Types.ObjectId(request.workspace.id)
  const { days: raw } = querySchema.parse(request.query)
  const days = raw === '7' ? 7 : raw === '90' ? 90 : 30
  const period = dashboardPeriod(days)
  const day = { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: 'UTC' } }
  const [conversations, messages] = await Promise.all([
    Conversation.aggregate<ConversationRow>([
      { $match: { workspaceId, createdAt: { $gte: period.previousStart, $lt: period.end } } },
      { $group: { _id: { day, status: '$status', channel: '$channel' }, count: { $sum: 1 } } },
    ]),
    Message.aggregate<MessageRow>([
      { $match: { workspaceId, createdAt: { $gte: period.start, $lt: period.end } } },
      { $group: { _id: { day, sender: '$senderType' }, count: { $sum: 1 } } },
    ]),
  ])
  response.set('Cache-Control', 'no-store')
  response.json({
    days, timezone: 'UTC', generatedAt: new Date().toISOString(),
    start: period.start.toISOString(), endExclusive: period.end.toISOString(),
    ...summarizeAnalytics(period.currentDates, period.previousDates, conversations, messages),
  })
})
