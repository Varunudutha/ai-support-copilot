import type { Request } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { Membership } from '../models/Membership.js'
import { User } from '../models/User.js'
import { Conversation } from '../models/Conversation.js'
import { SupportTicket } from '../models/SupportTicket.js'
import { canGrantRole, canManageMember } from '../services/teamPolicy.js'
import { AppError } from '../utils/appError.js'
import { asyncHandler } from '../utils/asyncHandler.js'

const roleSchema = z.enum(['admin', 'agent', 'viewer'])
const addSchema = z.object({ email: z.string().trim().email().max(254), role: roleSchema }).strict()
const updateSchema = z.object({
  role: roleSchema.optional(), status: z.enum(['active', 'suspended']).optional(),
}).strict().refine(value => value.role !== undefined || value.status !== undefined, 'No changes supplied')

function context(request: Request) {
  if (!request.authUser || !request.workspace) throw new AppError('Workspace access required', 403)
  return { actor: request.authUser, workspace: request.workspace }
}

export const listTeam = asyncHandler(async (request, response) => {
  const { workspace } = context(request)
  const rows = await Membership.find({ workspaceId: workspace.id }).sort({ joinedAt: 1 }).lean()
  const users = await User.find({ _id: { $in: rows.map(row => row.userId) } })
    .select('fullName email status').lean()
  const byId = new Map(users.map(user => [String(user._id), user]))
  response.json({ members: rows.map(row => {
    const user = byId.get(String(row.userId))
    return {
      id: String(row._id), userId: String(row.userId), role: row.role,
      status: row.status, joinedAt: row.joinedAt,
      fullName: user?.fullName ?? 'Unavailable account', email: user?.email ?? '',
      accountStatus: user?.status ?? 'unavailable',
    }
  }) })
})

export const addTeamMember = asyncHandler(async (request, response) => {
  const { workspace } = context(request)
  const input = addSchema.parse(request.body)
  if (!canGrantRole(workspace.role, input.role)) throw new AppError('Cannot grant this role', 403)
  const user = await User.findOne({ email: input.email.toLowerCase(), status: 'active' }).select('_id')
  if (!user) throw new AppError('No active registered account found for this email', 404, 'ACCOUNT_NOT_FOUND')
  try {
    await Membership.create({ workspaceId: workspace.id, userId: user._id, role: input.role, status: 'active' })
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      throw new AppError('This account already has a membership. Manage it in the team list.', 409, 'MEMBER_EXISTS')
    }
    throw error
  }
  response.status(201).json({ message: 'Registered account added to workspace' })
})

export const updateTeamMember = asyncHandler(async (request, response) => {
  const { actor, workspace } = context(request)
  const input = updateSchema.parse(request.body)
  const id = request.params.memberId
  if (!mongoose.isValidObjectId(id)) throw new AppError('Invalid membership ID', 400)
  const member = await Membership.findOne({ _id: id, workspaceId: workspace.id })
  if (!member) throw new AppError('Member not found', 404)
  if (!canManageMember(workspace.role, member.role, String(member.userId) === actor.id)) {
    throw new AppError('This membership is protected', 403, 'MEMBER_PROTECTED')
  }
  if (input.role && !canGrantRole(workspace.role, input.role)) throw new AppError('Cannot grant this role', 403)
  if (member.status === 'invited') throw new AppError('Pending invitations are not managed here', 409)
  if (input.status === 'active' && !await User.exists({ _id: member.userId, status: 'active' })) {
    throw new AppError('Account is not active', 409)
  }
  if (input.status === 'suspended' || input.role === 'viewer') {
    if (await SupportTicket.exists({ workspaceId: workspace.id, assignedTo: member.userId, status: { $in: ['open', 'in_progress'] } })) {
      throw new AppError('Reassign or unassign active tickets before removing support access.', 409, 'MEMBER_HAS_TICKETS')
    }
    if (await Conversation.exists({ workspaceId: workspace.id, assignedTo: member.userId, status: { $ne: 'closed' } })) {
      throw new AppError('Reassign or unassign active conversations before removing support access.', 409, 'MEMBER_HAS_CONVERSATIONS')
    }
  }
  const result = await Membership.updateOne({
    _id: member._id, workspaceId: workspace.id, role: member.role, status: member.status,
  }, { $set: input }, { runValidators: true })
  if (!result.matchedCount) throw new AppError('Membership changed. Refresh and try again.', 409)
  response.json({ message: 'Membership updated' })
})
