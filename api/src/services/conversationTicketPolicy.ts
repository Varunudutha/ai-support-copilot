import type { WorkspaceRole } from '../models/Membership.js'

export function canConvertConversation(role: WorkspaceRole, actorId: string, status: string, assignedTo: string | null): boolean {
  return status === 'pending' && (role === 'owner' || role === 'admin' || (role === 'agent' && (!assignedTo || assignedTo === actorId)))
}

export function buildConversationTicketText(subject: string | null | undefined, latestCustomerMessage: string | null | undefined) {
  const description = latestCustomerMessage?.trim().slice(0, 8000) || 'Customer requested human support. Review the linked conversation for details.'
  const preferred = subject?.trim() || latestCustomerMessage?.trim().replace(/\s+/g, ' ') || ''
  return { subject: preferred.length >= 2 ? preferred.slice(0, 160) : 'Customer support request', description }
}

export function isDuplicateTicketError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000
}
