export const notificationKinds = ['conversation.created','conversation.escalated','conversation.assigned','conversation.closed','ticket.created','ticket.updated'] as const
export type NotificationKind = typeof notificationKinds[number]
const flags = {
  'conversation.created': ['notifyNewConversation','inAppNewConversation'],
  'conversation.escalated': ['notifyConversationEscalated','inAppConversationEscalated'],
  'conversation.assigned': ['notifyConversationAssigned','inAppConversationAssigned'],
  'conversation.closed': ['notifyConversationResolved','inAppConversationResolved'],
  'ticket.created': ['notifyTicketActivity','inAppTicketActivity'],
  'ticket.updated': ['notifyTicketActivity','inAppTicketActivity'],
} as const
export function allowsNotification(kind: NotificationKind, workspace: object | null | undefined, personal: object | null | undefined): boolean {
  const [w,p] = flags[kind]
  return (workspace as Record<string,unknown> | null | undefined)?.[w] !== false && (personal as Record<string,unknown> | null | undefined)?.[p] !== false
}
export function isNotificationRecipient(kind: NotificationKind, role: string, userId: string, assignee: string | null): boolean {
  const admin = role === 'owner' || role === 'admin'
  if (!admin && role !== 'agent') return false
  if (kind === 'conversation.assigned') return !!assignee && userId === assignee
  if (kind === 'conversation.closed') return admin || userId === assignee
  if (kind === 'ticket.created' || kind === 'ticket.updated') return admin || !assignee || userId === assignee
  return true
}
export function notificationLabel(kind: NotificationKind): string {
  return ({'conversation.created':'New conversation','conversation.escalated':'Conversation needs human support','conversation.assigned':'Conversation assigned to you','conversation.closed':'Conversation closed','ticket.created':'New support ticket','ticket.updated':'Support ticket updated'})[kind]
}
