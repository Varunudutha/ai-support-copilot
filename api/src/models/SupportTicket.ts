import { Schema, model } from 'mongoose'
import { ticketStatuses, ticketPriorities } from '../services/ticketPolicy.js'

const activitySchema = new Schema({
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  actorName: { type: String, required: true },
  at: { type: Date, required: true },
  kind: { type: String, enum: ['created', 'updated', 'note'], required: true },
  message: { type: String, required: true, maxlength: 4000 },
}, { _id: false })

const schema = new Schema({
  workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
  customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
  sourceConversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', default: null },
  customerName: { type: String, required: true, maxlength: 100 },
  subject: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, required: true, trim: true, maxlength: 8000 },
  priority: { type: String, enum: ticketPriorities, required: true, default: 'medium' },
  status: { type: String, enum: ticketStatuses, required: true, default: 'open' },
  assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  resolvedAt: { type: Date, default: null },
  closedAt: { type: Date, default: null },
  revision: { type: Number, required: true, default: 0, min: 0 },
  activity: { type: [activitySchema], default: [] },
}, { timestamps: true })

schema.index({ workspaceId: 1, updatedAt: -1, _id: -1 })
schema.index({ workspaceId: 1, status: 1, updatedAt: -1 })
schema.index({ workspaceId: 1, assignedTo: 1, status: 1 })
schema.index({ workspaceId: 1, customerId: 1 })
// Conversion uses the source conversation ObjectId as the ticket _id for atomic uniqueness.
schema.index({ workspaceId: 1, sourceConversationId: 1 })
export const SupportTicket = model('SupportTicket', schema)
