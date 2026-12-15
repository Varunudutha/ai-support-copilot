import type { Request, Response } from 'express'
import { AuditEvent } from '../models/AuditEvent.js'
import { auditTarget, auditOutcome } from '../services/auditPolicy.js'
export function attachWorkspaceAudit(request: Request, response: Response): void {
  const workspace = request.workspace, actor = request.authUser
  if (!workspace || !actor) return
  const target = auditTarget(request.method, request.originalUrl, workspace.id)
  if (!target) return
  const started = Date.now()
  // The final response status is known only after finish. Do not block a business response on logging.
  response.once('finish', () => {
    const statusCode = response.statusCode
    void AuditEvent.create({ workspaceId: workspace.id, actorId: actor.id, actorRole: workspace.role, ...target,
      statusCode, outcome: auditOutcome(statusCode), durationMs: Math.max(0, Date.now() - started) })
      .catch(() => console.warn('Workspace audit write failed'))
  })
}
