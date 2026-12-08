import type { WorkspaceRole } from '../models/Membership.js'

export const ticketStatuses = ['open', 'in_progress', 'resolved', 'closed'] as const
export const ticketPriorities = ['low', 'medium', 'high', 'urgent'] as const
export type TicketStatus = typeof ticketStatuses[number]

export function canEditTicket(role: WorkspaceRole, actor: string, assignee: string | null): boolean {
  return role === 'owner' || role === 'admin' || (role === 'agent' && (!assignee || actor === assignee))
}

export function canAssignTicket(role: WorkspaceRole, actor: string, assignee: string | null): boolean {
  return role === 'owner' || role === 'admin' || (role === 'agent' && (!assignee || actor === assignee))
}

export function canTransitionTicket(from: TicketStatus, to: TicketStatus): boolean {
  if (from === to) return true
  if (from === 'closed') return to === 'open'
  if (from === 'resolved') return to === 'open' || to === 'closed'
  return true
}

export function escapeTicketSearch(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
