import { describe, expect, it } from 'vitest'
import { canAssignTicket, canEditTicket, canTransitionTicket, escapeTicketSearch } from '../src/services/ticketPolicy.js'

describe('support ticket policy', () => {
  it('allows owners and admins to manage any ticket', () => {
    expect(canEditTicket('owner', 'a', 'b')).toBe(true)
    expect(canAssignTicket('admin', 'a', 'b')).toBe(true)
  })
  it('limits agents to their own or unassigned tickets', () => {
    expect(canEditTicket('agent', 'a', null)).toBe(true)
    expect(canEditTicket('agent', 'a', 'a')).toBe(true)
    expect(canEditTicket('agent', 'a', 'b')).toBe(false)
    expect(canAssignTicket('agent', 'a', 'b')).toBe(false)
  })
  it('denies viewer mutations', () => {
    expect(canEditTicket('viewer', 'a', null)).toBe(false)
    expect(canAssignTicket('viewer', 'a', 'a')).toBe(false)
  })
  it('requires reopening closed and resolved tickets before returning to progress', () => {
    expect(canTransitionTicket('closed', 'open')).toBe(true)
    expect(canTransitionTicket('closed', 'in_progress')).toBe(false)
    expect(canTransitionTicket('resolved', 'closed')).toBe(true)
    expect(canTransitionTicket('resolved', 'in_progress')).toBe(false)
    expect(canTransitionTicket('open', 'in_progress')).toBe(true)
  })
  it('treats search input as literal text', () => {
    const pattern = new RegExp(escapeTicketSearch('order (123).*'), 'i')
    expect(pattern.test('order (123).*')).toBe(true)
    expect(pattern.test('order 123')).toBe(false)
  })
})
