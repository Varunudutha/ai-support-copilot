import { describe, expect, it } from 'vitest'
import { canGrantRole, canManageMember } from '../src/services/teamPolicy.js'

describe('team membership policy', () => {
  it('protects owners and self changes', () => {
    expect(canManageMember('owner', 'owner', false)).toBe(false)
    expect(canManageMember('admin', 'admin', true)).toBe(false)
  })
  it('allows owners to manage non-owner roles', () => {
    expect(canManageMember('owner', 'admin', false)).toBe(true)
    expect(canGrantRole('owner', 'admin')).toBe(true)
  })
  it('prevents admins from modifying or granting admin roles', () => {
    expect(canManageMember('admin', 'admin', false)).toBe(false)
    expect(canGrantRole('admin', 'admin')).toBe(false)
    expect(canManageMember('admin', 'agent', false)).toBe(true)
  })
  it('prevents agents and viewers from managing memberships', () => {
    expect(canManageMember('agent', 'viewer', false)).toBe(false)
    expect(canGrantRole('viewer', 'agent')).toBe(false)
  })
})
