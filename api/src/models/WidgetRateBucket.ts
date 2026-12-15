import { Schema, model } from 'mongoose'
const schema = new Schema({
  _id: { type: String, required: true },
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true },
}, { versionKey: false })
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
export const WidgetRateBucket = model('WidgetRateBucket', schema)
