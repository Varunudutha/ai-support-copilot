export type ConversationStatus = 'Closed' | 'Pending' | 'Open'

export interface Conversation {
  id: string
  customer: string
  initials: string
  email: string
  subject: string
  channel: string
  time: string
  status: ConversationStatus
  tone: 'violet' | 'blue' | 'amber' | 'green' | 'rose'
}

export type ChartRange = '7 days' | '30 days' | '90 days'
