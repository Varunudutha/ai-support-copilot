import mongoose from 'mongoose'
import type { RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import { workspaceQuotaKey } from '../services/securityPolicy.js'
import { attachWorkspaceAudit } from './workspaceAudit.js'
import { authorizeWorkspaceAccess } from '../services/workspaceService.js'
import type { WorkspaceRole } from '../models/Membership.js'
import { AppError } from '../utils/appError.js'

// Per-process safety limit, separate from public-widget quotas.
const workspaceLimiter = rateLimit({
  windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: request => workspaceQuotaKey(request.authUser!.id, request.workspace!.id),
  handler: (_request, _response, next) => next(new AppError('Too many workspace requests. Please retry shortly.', 429, 'RATE_LIMITED')),
})

export const requireWorkspaceAccess: RequestHandler = async (request, _response, next) => {
  try {
    if (!request.authUser) throw new AppError('Authentication required', 401)
    const headerWorkspaceId = request.header('x-workspace-id')
    const routeWorkspaceId = request.params.workspaceId
    if (headerWorkspaceId && routeWorkspaceId && headerWorkspaceId !== routeWorkspaceId) {
      throw new AppError('Workspace header does not match the requested workspace', 400, 'WORKSPACE_CONTEXT_MISMATCH')
    }
    const workspaceId = routeWorkspaceId || headerWorkspaceId
    if (!workspaceId || !mongoose.isValidObjectId(workspaceId)) {
      throw new AppError('A valid workspace identifier is required', 400, 'WORKSPACE_REQUIRED')
    }

    const { workspace, role } = await authorizeWorkspaceAccess(request.authUser.id, workspaceId)
    request.workspace = {
      id: String(workspace._id),
      name: workspace.name,
      slug: workspace.slug,
      role,
    }
    attachWorkspaceAudit(request, _response)
    return workspaceLimiter(request, _response, next)
  } catch (error) {
    next(error)
  }
}

export function requireWorkspaceRoles(...roles: WorkspaceRole[]): RequestHandler {
  return (request, _response, next) => {
    if (!request.workspace) return next(new AppError('Workspace context is required', 500, 'WORKSPACE_CONTEXT_MISSING'))
    if (!roles.includes(request.workspace.role)) {
      return next(new AppError('Your workspace role cannot perform this action', 403, 'INSUFFICIENT_WORKSPACE_ROLE'))
    }
    next()
  }
}
