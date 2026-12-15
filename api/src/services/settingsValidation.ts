import { z } from 'zod'

export const notificationPreferenceKeys = [
  'emailNewConversation', 'emailConversationAssigned', 'emailConversationEscalated',
  'emailConversationResolved', 'emailCustomerSatisfaction', 'emailAiFeedback',
  'emailDailyDigest', 'emailWeeklyReport', 'inAppNewConversation',
  'inAppConversationAssigned', 'inAppConversationEscalated', 'inAppConversationResolved',
  'inAppCustomerSatisfaction', 'inAppAiFeedback', 'inAppTicketActivity', 'pushNewConversation',
  'pushConversationAssigned', 'pushConversationEscalated',
] as const
const allowed = new Set<string>(notificationPreferenceKeys)
export const notificationPreferencesPatch = z.record(z.string(), z.boolean())
  .refine(value => Object.keys(value).every(key => allowed.has(key)), 'Unknown notification preference')
export function isValidTimezone(value: string): boolean {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true } catch { return false }
}
