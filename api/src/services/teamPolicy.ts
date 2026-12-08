import type { WorkspaceRole } from '../models/Membership.js'

export type ManagedRole = Exclude<WorkspaceRole, 'owner'>

export function canManageMember(actor: WorkspaceRole, target: WorkspaceRole, self: boolean): boolean {
  if (self || target === 'owner') return false
  return actor === 'owner' || (actor === 'admin' && target !== 'admin')
}

export function canGrantRole(actor: WorkspaceRole, role: ManagedRole): boolean {
  return actor === 'owner' || (actor === 'admin' && role !== 'admin')
}
