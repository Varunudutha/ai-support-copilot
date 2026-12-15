import { Schema, model } from 'mongoose'
import { auditAreas, auditOutcomes } from '../services/auditPolicy.js'
const schema = new Schema({
  workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  actorRole: { type: String, enum: ['owner','admin','agent','viewer'], required: true },
  area: { type: String, enum: auditAreas, required: true },
  operation: { type: String, required: true, maxlength: 120 },
  resourceId: { type: Schema.Types.ObjectId, default: null },
  statusCode: { type: Number, required: true, min: 100, max: 599 },
  outcome: { type: String, enum: auditOutcomes, required: true },
  durationMs: { type: Number, required: true, min: 0 },
  createdAt: { type: Date, required: true, default: Date.now },
}, { versionKey: false })
schema.index({ workspaceId: 1, createdAt: -1, _id: -1 })
schema.index({ workspaceId: 1, outcome: 1, createdAt: -1 })
schema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 })
export const AuditEvent = model('AuditEvent', schema)
