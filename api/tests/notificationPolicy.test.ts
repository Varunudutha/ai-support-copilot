import { describe, it, expect } from 'vitest'
import { allowsNotification, isNotificationRecipient, notificationLabel, notificationKinds } from '../src/services/notificationPolicy.js'
describe('notification policy', () => {
  it('defaults missing preferences to enabled', () => expect(allowsNotification('conversation.created',null,undefined)).toBe(true))
  it('honors workspace opt-out', () => expect(allowsNotification('conversation.escalated',{notifyConversationEscalated:false},{})).toBe(false))
  it('honors personal opt-out', () => expect(allowsNotification('ticket.updated',{}, {inAppTicketActivity:false})).toBe(false))
  it('never targets viewers', () => expect(notificationKinds.every(k => !isNotificationRecipient(k,'viewer','u','u'))).toBe(true))
  it('targets only the assignee for assignment', () => {expect(isNotificationRecipient('conversation.assigned','agent','a','a')).toBe(true);expect(isNotificationRecipient('conversation.assigned','owner','b','a')).toBe(false)})
  it('routes ticket updates to relevant support members', () => {expect(isNotificationRecipient('ticket.updated','admin','b','a')).toBe(true);expect(isNotificationRecipient('ticket.updated','agent','b','a')).toBe(false);expect(isNotificationRecipient('ticket.updated','agent','b',null)).toBe(true)})
  it('labels all supported events', () => expect(notificationKinds.every(k => notificationLabel(k).length>0)).toBe(true))
})
