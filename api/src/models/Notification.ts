import { Schema, model } from 'mongoose'
import { notificationKinds } from '../services/notificationPolicy.js'
const schema = new Schema({
  workspaceId: { type: Schema.Types.ObjectId, required: true, ref: 'Workspace' },
  userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  eventKey: { type: String, required: true, maxlength: 200 },
  kind: { type: String, enum: notificationKinds, required: true },
  entityId: { type: Schema.Types.ObjectId, required: true },
  title: { type: String, required: true, maxlength: 150 },
  readAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true },
}, { timestamps: true })
schema.index({ workspaceId: 1, userId: 1, eventKey: 1 }, { unique: true })
schema.index({ workspaceId: 1, userId: 1, createdAt: -1, _id: -1 })
schema.index({ workspaceId: 1, userId: 1, readAt: 1 })
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
export const Notification = model('Notification', schema)
