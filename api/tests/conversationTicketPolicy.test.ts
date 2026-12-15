import { describe, expect, it } from 'vitest'
import { buildConversationTicketText, canConvertConversation, isDuplicateTicketError } from '../src/services/conversationTicketPolicy.js'

describe('conversation ticket conversion policy', () => {
  it('allows admins and owners to convert pending conversations', () => {
    expect(canConvertConversation('owner', 'a', 'pending', 'b')).toBe(true)
    expect(canConvertConversation('admin', 'a', 'pending', 'b')).toBe(true)
  })
  it('allows agents to convert only their own or unassigned pending conversations', () => {
    expect(canConvertConversation('agent', 'a', 'pending', 'a')).toBe(true)
    expect(canConvertConversation('agent', 'a', 'pending', null)).toBe(true)
    expect(canConvertConversation('agent', 'a', 'pending', 'b')).toBe(false)
  })
  it('rejects viewers and non-pending conversations', () => {
    expect(canConvertConversation('viewer', 'a', 'pending', null)).toBe(false)
    expect(canConvertConversation('owner', 'a', 'open', null)).toBe(false)
    expect(canConvertConversation('owner', 'a', 'closed', null)).toBe(false)
  })
  it('uses the conversation subject and latest customer message', () => {
    expect(buildConversationTicketText(' Refund ', ' Please investigate. ')).toEqual({ subject: 'Refund', description: 'Please investigate.' })
  })
  it('derives a bounded subject and description when no subject is available', () => {
    const text = buildConversationTicketText(null, 'x'.repeat(9000))
    expect(text.subject).toHaveLength(160)
    expect(text.description).toHaveLength(8000)
  })
  it('provides a valid fallback without customer message content', () => {
    expect(buildConversationTicketText(' ', null)).toMatchObject({ subject: 'Customer support request' })
    expect(buildConversationTicketText(' ', null).description).not.toBe('')
  })
  it('recognizes only duplicate key errors', () => {
    expect(isDuplicateTicketError({ code: 11000 })).toBe(true)
    expect(isDuplicateTicketError({ code: 50 })).toBe(false)
    expect(isDuplicateTicketError(null)).toBe(false)
  })
})
